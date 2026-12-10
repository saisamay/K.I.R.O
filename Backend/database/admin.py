#!/usr/bin/env python3
"""Read-only audit by default; additive explicit initialization. Uses gcloud's active account."""
import argparse, hashlib, json, pathlib, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
SCHEMA = HERE / "schema.v2.json"
SEED = HERE / "catalog.seed.json"
INDEXES = HERE.parent / "firestore.indexes.json"
PROJECT = "kiro-db28d"

def load(path):
    return json.loads(path.read_text())

def slug(value):
    return bool(re.fullmatch(r"[a-z0-9_]{1,128}", value))

def typed(value, spec):
    if spec.endswith("?"):
        return value is None or typed(value, spec[:-1])
    if spec.startswith("enum("):
        return isinstance(value, str) and value in spec[5:-1].split("|")
    if spec in ("uint", "positive", "int", "ms"):
        return type(value) is int and abs(value) <= 9007199254740991 and (spec == "int" or value >= (1 if spec == "positive" else 0))
    if spec == "bool":
        return type(value) is bool
    if spec == "map":
        return isinstance(value, dict)
    if spec == "ids":
        return isinstance(value, list) and all(typed(v, "id") for v in value)
    if not isinstance(value, str):
        return False
    if spec == "id":
        return bool(re.fullmatch(r"[A-Za-z0-9_-]{1,128}", value))
    if spec == "slug":
        return slug(value)
    if spec == "email":
        return bool(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value))
    if spec == "date":
        from datetime import date
        try:
            return date.fromisoformat(value).isoformat() == value
        except ValueError:
            return False
    if spec == "url":
        return value.startswith("https://") and len(value) <= 2048
    return spec == "text" and len(value) <= 16000

def validate(schema, entity, doc):
    fields = next(x["fields"] for x in schema["entities"] if x["entity"] == entity)
    for key, spec in fields.items():
        if key not in doc:
            if not spec.endswith("?"):
                raise ValueError(f"{entity}: missing {key}")
        elif not typed(doc[key], spec):
            raise ValueError(f"{entity}: invalid {key}")
    if set(doc) - set(fields):
        raise ValueError(f"{entity}: unknown fields {sorted(set(doc)-set(fields))}")
    return doc

def desired_docs(schema, seed, now):
    manifest_hash = hashlib.sha256(SCHEMA.read_bytes()).hexdigest()
    catalog_hash = hashlib.sha256(SEED.read_bytes()).hexdigest()
    docs = {}
    for c in seed["categories"]:
        if not slug(c["id"]):
            raise ValueError("invalid category ID")
        docs["gameCategories/"+c["id"]] = validate(schema,"game_category",{"name":c["name"],"iconUrl":c["iconUrl"]})
    for g in seed["games"]:
        gid = g["id"]
        if not typed(gid,"id") or "gameCategories/"+g["categoryId"] not in docs:
            raise ValueError("invalid game or category")
        docs["games/"+gid] = validate(schema,"game",dict(ownerUid=None,categoryId=g["categoryId"],parentGameId=None,title=g["title"],description=g["description"],thumbnailUrl=None,isMultiplayer=False,maxPlayers=1,allowRemix=True,status="approved",playCount=0,activeVersionId="1",createdAt=now,publishedAt=now,source="builtin",genre=g["genre"],icon=g["icon"],color=g["color"]))
        docs["games/"+gid+"/versions/1"] = validate(schema,"game_version",dict(gameId=gid,versionNumber=1,promptText=None,authorUid=None,aiModelName=None,engineVersion="kiro-bundled-v1",sdkVersion="kiro-sdk-v1",stylePresetId=None,bundleUrl=None,runtimeEntry=g["runtimeEntry"],config=g["config"],createdAt=now))
    docs["schemaMetadata/current"] = {"version":schema["version"],"manifestSha256":manifest_hash,"catalogSha256":catalog_hash,"initializedAt":now,"entityCount":len(schema["entities"]),"status":"foundation_initialized"}
    return docs

def value(v):
    if v is None: return {"nullValue":None}
    if isinstance(v,bool): return {"booleanValue":v}
    if type(v) is int: return {"integerValue":str(v)}
    if isinstance(v,float): return {"doubleValue":v}
    if isinstance(v,str): return {"stringValue":v}
    if isinstance(v,list): return {"arrayValue":{"values":[value(x) for x in v]}}
    if isinstance(v,dict): return {"mapValue":{"fields":{k:value(x) for k,x in v.items()}}}
    raise TypeError(type(v))

class Api:
    def __init__(self, project):
        self.project=project
        self.db=f"projects/{project}/databases/(default)"
        self.base="https://firestore.googleapis.com/v1/"+self.db
        self.token=subprocess.check_output(["gcloud","auth","print-access-token","--project="+project],text=True).strip()
    def call(self, method, suffix, data=None, allow404=False):
        req=urllib.request.Request(self.base+suffix,data=None if data is None else json.dumps(data).encode(),method=method,headers={"Authorization":"Bearer "+self.token,"x-goog-user-project":self.project,"Content-Type":"application/json"})
        try:
            with urllib.request.urlopen(req,timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if allow404 and e.code==404: return None
            # Report only known schema endpoint paths and the canonical API status, not response messages or data.
            try:
                status = json.loads(e.read()).get("error", {}).get("status", "")
            except (ValueError, OSError, AttributeError):
                status = ""
            if not isinstance(status, str) or not re.fullmatch(r"[A-Z_]{1,48}", status):
                status = "UNKNOWN"
            endpoint = suffix.split("?", 1)[0]
            raise RuntimeError(f"Firestore {method} {endpoint}: HTTP {e.code} ({status})") from None
    def root_collections(self):
        result=[]; token=None
        while True:
            body={"pageSize":100}
            if token: body["pageToken"]=token
            r=self.call("POST","/documents:listCollectionIds",body)
            result.extend(r.get("collectionIds",[])); token=r.get("nextPageToken")
            if not token: return sorted(result)
    def sample_fields(self, collection):
        r=self.call("GET","/documents/"+urllib.parse.quote(collection,safe="")+"?pageSize=1")
        docs=r.get("documents",[])
        return sorted(docs[0].get("fields",{})) if docs else []
    def index_list(self, group):
        # List once at database scope through the supported Cloud SDK.
        if not hasattr(self, "_indexes"):
            raw = subprocess.check_output(["gcloud", "firestore", "indexes", "composite", "list", "--project="+self.project, "--database=(default)", "--format=json"], text=True, timeout=120)
            rows = json.loads(raw)
            if not isinstance(rows, list):
                raise RuntimeError("Unexpected composite index inventory response")
            self._indexes = {}
            for row in rows:
                match = re.fullmatch(r"projects/[^/]+/databases/[^/]+/collectionGroups/([^/]+)/indexes/[^/]+", row.get("name", ""))
                if not match:
                    raise RuntimeError("Unexpected composite index resource name")
                self._indexes.setdefault(match.group(1), []).append(row)
        return self._indexes.get(group, [])
    def get_doc(self,path):
        return self.call("GET","/documents/"+path,allow404=True)
    def create_docs(self,docs):
        writes=[{"update":{"name":self.db+"/documents/"+path,"fields":{k:value(v) for k,v in row.items()}},"currentDocument":{"exists":False}} for path,row in docs.items()]
        if writes: self.call("POST","/documents:commit",{"writes":writes})

def index_signature(index):
    fields=tuple((f["fieldPath"],f.get("order"),f.get("arrayConfig")) for f in index["fields"] if f["fieldPath"]!="__name__")
    return (index["queryScope"],fields)

def inventory(api, docs, indexes):
    missing=[]; conflicts=[]; existing=[]
    for path,row in docs.items():
        remote=api.get_doc(path)
        if remote is None:
            missing.append(path);continue
        fields=remote.get("fields",{})
        # Preserve live counters and first creation time; never overwrite anything.
        stable=set(row)-{"playCount","createdAt","publishedAt","initializedAt"}
        if any(fields.get(k)!=value(row[k]) for k in stable):
            conflicts.append(path)
        else: existing.append(path)
    current={g:api.index_list(g) for g in sorted({x["collectionGroup"] for x in indexes["indexes"]})}
    planned=[]; ready=0; building=0
    for i in indexes["indexes"]:
        matches=[x for x in current[i["collectionGroup"]] if index_signature(i)==index_signature(x)]
        if not matches: planned.append(i)
        elif any(x.get("state")=="READY" for x in matches): ready+=1
        else: building+=1
    return missing,conflicts,existing,planned,ready,building

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--project",required=True)
    p.add_argument("--apply",action="store_true",help="create missing foundation documents/indexes; never delete or overwrite")
    args=p.parse_args()
    if args.project!=PROJECT: p.error("expected the approved Kiro Firebase project")
    schema=load(SCHEMA); seed=load(SEED); indexes=load(INDEXES)
    docs=desired_docs(schema,seed,int(time.time()*1000))
    api=Api(args.project)
    print('Audit: listing existing collections (read-only)',file=sys.stderr,flush=True)
    roots=api.root_collections()
    print('Audit: checking foundation documents and composite indexes (read-only)',file=sys.stderr,flush=True)
    missing,conflicts,existing,planned,ready,building=inventory(api,docs,indexes)
    print('Audit: sampling existing field names (read-only)',file=sys.stderr,flush=True)
    report={"project":args.project,"mode":"apply" if args.apply else "audit","existingRootCollections":roots,"existingRootFieldSamples":{c:api.sample_fields(c) for c in roots if c in {"users","publishedGames","creatorApplications","drafts","groups","friendships","stories","games","uniqueEmails","uniqueUsernames"}},"logicalEntities":len(schema["entities"]),"catalogGames":len(seed["games"]),"foundationDocumentsMissing":len(missing),"foundationDocumentsMatching":len(existing),"conflicts":conflicts,"indexesReady":ready,"indexesBuildingOrOther":building,"indexesMissing":len(planned),"writesPerformed":False}
    print(json.dumps(report,indent=2),flush=True)
    if conflicts: raise RuntimeError("Existing foundation documents differ; stop and review. No writes performed.")
    if not args.apply: return
    # One atomic create-only batch; concurrent modifications fail rather than overwrite.
    api.create_docs({path:docs[path] for path in missing})
    for i in planned:
        group=i["collectionGroup"]
        body={k:v for k,v in i.items() if k!="collectionGroup"}
        api.call("POST","/collectionGroups/"+group+"/indexes",body)
    print(json.dumps({"createdDocuments":len(missing),"indexBuildsRequested":len(planned),"note":"Re-run audit; indexes may still be building. Existing user and legacy collections untouched."},indent=2))
if __name__=="__main__":
    try: main()
    except (RuntimeError,ValueError,subprocess.CalledProcessError,subprocess.TimeoutExpired,urllib.error.URLError) as e:
        print(str(e),file=sys.stderr);sys.exit(1)
