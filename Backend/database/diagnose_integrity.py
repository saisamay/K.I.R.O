#!/usr/bin/env python3
"""Read-only legacy profile diagnosis; outputs aggregates and field names, not identities."""
import argparse, collections, datetime, json, re, sys, urllib.parse, urllib.request, urllib.error, subprocess
from admin import Api, HERE, PROJECT, typed
from integrity import list_rows, deployed_rules_sources, CAP

def lookup_accounts(api, ids):
    users={}
    eligible=[uid for uid in ids if isinstance(uid,str) and 0<len(uid)<=128]
    for start in range(0,len(eligible),100):
        chunk=eligible[start:start+100]
        fields=urllib.parse.urlencode({"fields":"users(localId,email,emailVerified,disabled)"})
        url=f"https://identitytoolkit.googleapis.com/v1/projects/{api.project}/accounts:lookup?"+fields
        request=urllib.request.Request(url,data=json.dumps({"localId":chunk}).encode(),headers={"Authorization":"Bearer "+api.token,"x-goog-user-project":api.project,"Content-Type":"application/json"},method="POST")
        try:
            with urllib.request.urlopen(request,timeout=60) as response:
                result=json.load(response)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"Firebase Auth account lookup HTTP {e.code}; identity reconciliation incomplete") from None
        for row in result.get("users",[]):
            if row.get("localId") not in chunk:raise RuntimeError("Unexpected account lookup result")
            users[row["localId"]]=row
    return users

def classify(users,accounts):
    groups=collections.Counter();issues=collections.Counter();field_shapes=collections.Counter()
    for uid,row in users.items():
        account=accounts.get(uid)
        complete=row.get("onboardingComplete") is True
        group="completed" if complete else "legacy_or_incomplete"
        state="auth_missing" if account is None else "auth_disabled" if account.get("disabled") is True else "auth_verified" if account.get("emailVerified") is True else "auth_unverified"
        groups[group+"_"+state]+=1
        if not complete:
            field_shapes[",".join(sorted(row))]+=1
            if "uid" not in row:issues["legacy_uid_field_absent"]+=1
            elif row["uid"]!=uid:issues["legacy_uid_field_conflicts"]+=1
            if "coins" not in row:issues["legacy_balance_absent"]+=1
            elif not typed(row["coins"],"uint"):issues["legacy_balance_invalid"]+=1
            else:issues["legacy_balance_valid"]+=1
            if row.get("email") and account and isinstance(row["email"],str) and row["email"].strip().lower()!=str(account.get("email","")).strip().lower():issues["legacy_email_conflicts_with_auth"]+=1
        elif account and str(row.get("email","")).strip().lower()!=str(account.get("email","")).strip().lower():
            issues["completed_email_conflicts_with_auth"]+=1
    return {"profileClasses":dict(groups),"legacyFieldShapes":[{"fields":s.split(",") if s else [],"count":n} for s,n in sorted(field_shapes.items())],"diagnosticCounts":dict(issues)}

def rules_classification(sources,expected):
    def tokens(s):
        # Conservative comparison to this exact simple deny-all source.
        return re.sub(r"\s+","",re.sub(r"/\*.*?\*/|//[^\n]*","",s,flags=re.S))
    if len(sources)!=1:return "different_or_multifile"
    source=sources[0].get("content","")
    if source.strip()==expected.strip():return "exact_match"
    if tokens(source)==tokens(expected):return "same_deny_all_after_comment_whitespace_normalization"
    return "different_requires_rules_review"

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("--project",required=True);args=parser.parse_args()
    if args.project!=PROJECT:parser.error("expected the approved Kiro Firebase project")
    api=Api(args.project)
    snapshot=(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(seconds=3)).isoformat(timespec="microseconds").replace("+00:00","Z")
    # List all field names for five current profiles; don't print values.
    rows=list_rows(api,"users",[],snapshot)
    accounts=lookup_accounts(api,list(rows))
    result=classify(rows,accounts)
    sources=deployed_rules_sources(api)
    result.update({"project":api.project,"profilesChecked":len(rows),"authMatches":len(accounts),"rulesSourceClassification":rules_classification(sources,(HERE.parent/"firestore.rules").read_text()),"writesPerformed":False})
    print(json.dumps(result,indent=2))
if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,subprocess.CalledProcessError,urllib.error.URLError) as e:
        print(str(e),file=sys.stderr);sys.exit(1)
