#!/usr/bin/env python3
"""Read-only live integrity audit. Prints counts and issue categories, never user identifiers."""
import argparse
import collections
import datetime
import hashlib
import json
import re
import sys
import urllib.parse
import urllib.request
import urllib.error
import subprocess
from admin import Api, HERE, PROJECT, typed

CAP = 1000

def decode(fields):
    def one(v):
        if "stringValue" in v: return v["stringValue"]
        if "integerValue" in v: return int(v["integerValue"])
        if "booleanValue" in v: return v["booleanValue"]
        if "nullValue" in v: return None
        return object()
    return {k:one(v) for k,v in fields.items()}

def list_rows(api, collection, fields, read_time):
    out={}; token=None
    while True:
        q=[("pageSize",100),("readTime",read_time)]+[("mask.fieldPaths",f) for f in fields]
        if token: q.append(("pageToken",token))
        page=api.call("GET","/documents/"+collection+"?"+urllib.parse.urlencode(q))
        for doc in page.get("documents",[]):
            out[doc["name"].rsplit("/",1)[-1]]=decode(doc.get("fields",{}))
        if len(out)>CAP: raise RuntimeError("Audit cap exceeded; use a separately approved paginated audit")
        token=page.get("nextPageToken")
        if not token:return out
        if len(out)>=CAP: raise RuntimeError("Audit cap reached; audit incomplete")

def check(users, emails, names, apps):
    issues=collections.Counter()
    expected_emails={}; expected_names={}
    for uid,u in users.items():
        if u.get("uid")!=uid: issues["user_uid_mismatch"]+=1
        if not typed(u.get("coins"),"uint"): issues["invalid_coin_balance"]+=1
        if u.get("accountStatus") not in ("active","suspended","disabled"): issues["invalid_account_status"]+=1
        if u.get("onboardingComplete") is not True:
            issues["incomplete_profile_requires_review"]+=1
            continue
        mail=u.get("email"); name=u.get("username")
        if not typed(mail,"email") or mail!=mail.strip().lower():
            issues["invalid_normalized_email"]+=1
        else:
            key=hashlib.sha256(mail.encode()).hexdigest()
            if key in expected_emails:issues["duplicate_email"]+=1
            expected_emails[key]=uid
            if emails.get(key,{}).get("uid")!=uid:issues["email_reservation_mismatch"]+=1
        if not isinstance(name,str) or not re.fullmatch(r"[a-z0-9_]{3,24}",name):
            issues["invalid_normalized_username"]+=1
        else:
            if name in expected_names:issues["duplicate_username"]+=1
            expected_names[name]=uid
            if names.get(name,{}).get("uid")!=uid:issues["username_reservation_mismatch"]+=1
        if any(not isinstance(u.get(k),str) or not u[k].strip() for k in ("firstName","lastName")):
            issues["missing_profile_name"]+=1
    for key,row in emails.items():
        if expected_emails.get(key)!=row.get("uid") or key not in expected_emails:issues["orphan_or_wrong_email_reservation"]+=1
    for key,row in names.items():
        if expected_names.get(key)!=row.get("uid") or key not in expected_names:issues["orphan_or_wrong_username_reservation"]+=1
    for uid,row in apps.items():
        if uid not in users or row.get("uid")!=uid:issues["creator_identity_mismatch"]+=1
        if row.get("status") not in ("pending","approved","rejected"):issues["invalid_creator_status"]+=1
    return dict(issues)

def deployed_rules_sources(api):
    def get(path):
        url="https://firebaserules.googleapis.com/v1/"+path
        req=urllib.request.Request(url,headers={"Authorization":"Bearer "+api.token})
        try:
            with urllib.request.urlopen(req,timeout=60) as response:return json.load(response)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"Firebase Rules read HTTP {e.code}; deployed rules not verified") from None
    release=get("projects/"+api.project+"/releases/cloud.firestore")
    name=release.get("rulesetName","")
    if not re.fullmatch(r"projects/"+re.escape(api.project)+r"/rulesets/[A-Za-z0-9_-]+",name):
        raise RuntimeError("Unexpected ruleset reference")
    sources=get(name).get("source",{}).get("files",[])
    return sources

def rules_match_expected(sources, expected):
    # Only ignore blank lines, leading/trailing line whitespace and standalone
    # line comments. Never strip whitespace inside expressions or string literals.
    def canonical(source):
        return tuple(line.strip() for line in source.splitlines()
                     if line.strip() and not line.lstrip().startswith("//"))
    return (len(sources)==1 and isinstance(sources[0].get("content"),str)
            and canonical(sources[0]["content"])==canonical(expected))

def rules_source_matches(api):
    sources=deployed_rules_sources(api)
    expected=(HERE.parent/"firestore.rules").read_text()
    return rules_match_expected(sources,expected)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--project",required=True)
    args=p.parse_args()
    if args.project!=PROJECT:p.error("expected the approved Kiro Firebase project")
    api=Api(args.project)
    # One consistent historical snapshot for all identity collection reads.
    snapshot=(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(seconds=3)).isoformat(timespec="microseconds").replace("+00:00","Z")
    users=list_rows(api,"users",["uid","email","username","coins","accountStatus","onboardingComplete","firstName","lastName"],snapshot)
    emails=list_rows(api,"uniqueEmails",["uid"],snapshot)
    names=list_rows(api,"uniqueUsernames",["uid"],snapshot)
    apps=list_rows(api,"creatorApplications",["uid","status"],snapshot)
    issues=check(users,emails,names,apps)
    rules=rules_source_matches(api)
    report={"project":args.project,"mode":"read-only","snapshot":snapshot,"usersChecked":len(users),"emailReservationsChecked":len(emails),"usernameReservationsChecked":len(names),"creatorApplicationsChecked":len(apps),"integrityIssues":issues,"deployedRulesMatchRepository":rules,"writesPerformed":False,"passed":not issues and rules}
    print(json.dumps(report,indent=2))
    return 0 if report["passed"] else 2
if __name__=="__main__":
    try:sys.exit(main())
    except (RuntimeError,ValueError,subprocess.CalledProcessError,urllib.error.URLError) as e:
        print(str(e),file=sys.stderr);sys.exit(1)
