#!/usr/bin/env python3
"""Explicit migration for the official 15-game catalogue. Audit by default; never delete games."""
import argparse, hashlib, json, time, re, urllib.request, urllib.error
from admin import Api, PROJECT, HERE, SCHEMA, INDEXES, SEED, load, validate, value, index_signature

PROPOSAL=HERE/"catalog-v2.seed.proposed.json"
def field(doc,key):
    return (doc or {}).get("fields",{}).get(key,{})
def eq(doc,key,v): return field(doc,key)==value(v)
def auth_lookup(api,uid):
    url=f"https://identitytoolkit.googleapis.com/v1/projects/{api.project}/accounts:lookup"
    req=urllib.request.Request(url,data=json.dumps({"localId":[uid]}).encode(),headers={"Authorization":"Bearer "+api.token,"x-goog-user-project":api.project,"Content-Type":"application/json"},method="POST")
    try:
        with urllib.request.urlopen(req,timeout=30) as r: rows=json.load(r).get("users",[])
    except urllib.error.HTTPError as e: raise RuntimeError(f"Firebase Auth lookup HTTP {e.code}; no database changes made") from None
    if len(rows)!=1 or rows[0].get("localId")!=uid or rows[0].get("disabled") or not rows[0].get("emailVerified") or not rows[0].get("email"): raise RuntimeError("Official account must be a real, enabled, email-verified Firebase user")
    return rows[0]
def plan(api,uid,account,now):
    schema=load(SCHEMA);seed=load(PROPOSAL);old=load(SEED)
    if len(seed["games"])!=15 or len({g["id"] for g in seed["games"]})!=15: raise RuntimeError("Invalid launch catalogue")
    if set(g["id"] for g in seed["games"]) & set(g["id"] for g in old["games"]): raise RuntimeError("Legacy ID collision")
    writes=[]; created=0; archived=0
    def write(path,row,prior=None,merge=False):
        w={"update":{"name":api.db+"/documents/"+path,"fields":{k:value(v) for k,v in row.items()}},"currentDocument":{"updateTime":prior["updateTime"]} if prior else {"exists":False}}
        if merge: w["updateMask"]={"fieldPaths":list(row)}
        writes.append(w)
    def create_or_match(path,row,ignore=()):
        nonlocal created
        doc=api.get_doc(path)
        if doc:
            if any(not eq(doc,k,v) for k,v in row.items() if k not in ignore): raise RuntimeError("Conflict: "+path)
        else: write(path,row);created+=1
    user_path="users/"+uid;user=api.get_doc(user_path)
    if not user or not eq(user,"uid",uid) or not eq(user,"email",account["email"].strip().lower()) or not eq(user,"accountStatus","active") or not eq(user,"onboardingComplete",True): raise RuntimeError("Official Firebase account must first complete Kiro onboarding")
    name=field(user,"username").get("stringValue")
    if name not in ("kiro_official","kiro"): raise RuntimeError("Use the dedicated account with username kiro_official, not a personal account")
    email_key=hashlib.sha256(account["email"].strip().lower().encode()).hexdigest()
    email_ref=api.get_doc("uniqueEmails/"+email_key)
    if not eq(email_ref,"uid",uid): raise RuntimeError("Email reservation mismatch")
    own_index=api.get_doc("uniqueUsernames/"+name)
    if not eq(own_index,"uid",uid): raise RuntimeError("Username reservation mismatch")
    official=api.get_doc("uniqueUsernames/kiro")
    if official and not eq(official,"uid",uid): raise RuntimeError("Official username belongs to another account; stop")
    if name!="kiro":
        if not official:write("uniqueUsernames/kiro",{"uid":uid})
        writes.append({"delete":api.db+"/documents/uniqueUsernames/"+name,"currentDocument":{"updateTime":own_index["updateTime"]}})
        write(user_path,{"username":"kiro","firstName":"Kiro","lastName":"Official","name":"K.I.R.O Official","bio":"Discover. Play. Create.","schemaVersion":2},user,True)
    app_path="creatorApplications/"+uid;app=api.get_doc(app_path)
    if app and (not eq(app,"uid",uid) or not eq(app,"status","approved")):raise RuntimeError("Official creator application conflict; review first")
    if not app:write(app_path,{"uid":uid,"note":"Official platform creator","portfolioUrl":None,"status":"approved","reviewedByAdminUid":uid,"reviewNotes":"Official account provisioning","submittedAt":now,"reviewedAt":now})
    for c in seed["categories"]:
        create_or_match("gameCategories/"+c["id"],validate(schema,"game_category",{"name":c["name"],"iconUrl":c["iconUrl"]}))
    for g in seed["games"]:
        gid=g["id"];path="games/"+gid
        if g["runtimeEntry"]!="bundled-v2:"+gid:raise RuntimeError("Unsupported official runtime")
        row=validate(schema,"game",dict(ownerUid=uid,categoryId=g["categoryId"],parentGameId=None,title=g["title"],description=g["description"],thumbnailUrl=None,isMultiplayer=False,maxPlayers=1,allowRemix=True,status="approved",playCount=0,activeVersionId="1",createdAt=now,publishedAt=now,source="builtin",genre=g["genre"],icon=g["icon"],color=g["color"]))
        version=validate(schema,"game_version",dict(gameId=gid,versionNumber=1,promptText=None,authorUid=uid,aiModelName=None,engineVersion="kiro-bundled-v2",sdkVersion="2.0.0",stylePresetId=None,bundleUrl=None,runtimeEntry=g["runtimeEntry"],config=g["config"],createdAt=now))
        create_or_match(path,row,("playCount","createdAt","publishedAt"));create_or_match(path+"/versions/1",version,("createdAt",))
    for g in old["games"]:
        path="games/"+g["id"];doc=api.get_doc(path)
        if not doc:continue
        if not eq(doc,"source","builtin") or not eq(doc,"ownerUid",None) or not (eq(doc,"status","approved") or eq(doc,"status","archived")):raise RuntimeError("Legacy record changed: "+path)
        if eq(doc,"status","approved"):write(path,{"status":"archived"},doc,True);archived+=1
    marker="schemaMetadata/catalogV2";marker_doc=api.get_doc(marker)
    checkpoint={"officialUid":uid,"gameCount":15,"seedSha256":hashlib.sha256(PROPOSAL.read_bytes()).hexdigest(),"completedAt":now}
    if marker_doc:
        if any(not eq(marker_doc,k,v) for k,v in checkpoint.items() if k!="completedAt"):raise RuntimeError("Catalogue checkpoint conflict")
    else:write(marker,checkpoint)
    return writes,created,archived
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--project",required=True);p.add_argument("--official-uid",required=True);p.add_argument("--apply",action="store_true");p.add_argument("--grant-admin",action="store_true",help="Explicitly grant admin claim to the verified dedicated official account")
    a=p.parse_args()
    if a.project!=PROJECT or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}",a.official_uid):p.error("Invalid project or UID")
    if a.grant_admin and not a.apply:p.error("--grant-admin requires --apply")
    api=Api(a.project);account=auth_lookup(api,a.official_uid);claims=json.loads(account.get("customAttributes") or "{}")
    if not isinstance(claims,dict):raise RuntimeError("Unexpected custom claims")
    writes,created,archived=plan(api,a.official_uid,account,int(time.time()*1000))
    index=load(INDEXES)["indexes"][-1];matches=[x for x in api.index_list("games") if index_signature(x)==index_signature(index)]
    ready=any(x.get("state")=="READY" for x in matches)
    print(json.dumps({"mode":"apply" if a.apply else "audit","officialAccountVerified":True,"officialAdmin":claims.get("admin") is True,"plannedWrites":len(writes),"newCatalogRecords":created,"legacyGamesToArchive":archived,"ownerIndexReady":ready,"writesPerformed":False},indent=2),flush=True)
    if not a.apply:return
    if claims.get("admin") is not True and not a.grant_admin:raise RuntimeError("Official account lacks admin claim; use explicit --grant-admin only for this dedicated account")
    if writes:api.call("POST","/documents:commit",{"writes":writes})
    if claims.get("admin") is not True:
        # Firebase Auth is separate from Firestore; if this step fails, rerun after checking the error.
        claims["admin"]=True
        url=f"https://identitytoolkit.googleapis.com/v1/projects/{api.project}/accounts:update"
        req=urllib.request.Request(url,data=json.dumps({"localId":a.official_uid,"customAttributes":json.dumps(claims,separators=(",",":"))}).encode(),headers={"Authorization":"Bearer "+api.token,"x-goog-user-project":api.project,"Content-Type":"application/json"},method="POST")
        try:
            with urllib.request.urlopen(req,timeout=30) as r:json.load(r)
        except urllib.error.HTTPError as e:raise RuntimeError(f"Catalogue committed, admin claim update failed HTTP {e.code}; rerun after resolving IAM") from None
    if not matches:api.call("POST","/collectionGroups/games/indexes",{k:v for k,v in index.items() if k!="collectionGroup"})
    remaining,_,_=plan(api,a.official_uid,auth_lookup(api,a.official_uid),int(time.time()*1000))
    print(json.dumps({"catalogueVerified":not remaining,"officialAdminVerified":json.loads(auth_lookup(api,a.official_uid).get("customAttributes") or "{}").get("admin") is True,"writesPerformed":bool(writes),"ownerIndexReady":ready,"note":"Run audit again after index becomes READY. Sign out/in to refresh official admin token."},indent=2))
if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,urllib.error.URLError) as e:raise SystemExit(str(e))
