import unittest
from official_catalog import plan, PROPOSAL
from admin import load,SEED,value
class Fake:
    db="projects/kiro-db28d/databases/(default)"
    def __init__(self):
        import hashlib
        self.rows={}
        self.put("users/official",{"uid":"official","email":"official@example.com","username":"kiro_official","accountStatus":"active","onboardingComplete":True,"coins":18})
        self.put("uniqueEmails/"+hashlib.sha256(b"official@example.com").hexdigest(),{"uid":"official"})
        self.put("uniqueUsernames/kiro_official",{"uid":"official"})
        self.put("games/slide",{"ownerUid":None,"source":"builtin","status":"approved","playCount":42})
    def put(self,path,row):self.rows[path]={"fields":{k:value(v) for k,v in row.items()},"updateTime":"2026-12-09T00:00:00Z"}
    def get_doc(self,path):return self.rows.get(path)
    def apply(self,writes):
        for w in writes:
            path=(w.get("delete") or w["update"]["name"]).split("/documents/",1)[1]
            if "delete" in w:del self.rows[path];continue
            fields=w["update"]["fields"]
            self.rows[path]={"fields":{**(self.rows.get(path,{}).get("fields",{}) if "updateMask" in w else {}),**fields},"updateTime":"2026-12-09T00:01:00Z"}
class OfficialCatalogTests(unittest.TestCase):
    def test_plan_is_read_only_idempotent_and_preserves_legacy(self):
        import copy
        f=Fake();prior=copy.deepcopy(f.rows);account={"email":"official@example.com"}
        writes,created,archived=plan(f,"official",account,1000)
        self.assertEqual(f.rows,prior);self.assertEqual((created,archived),(36,1))
        self.assertTrue(all("currentDocument" in w for w in writes));f.apply(writes)
        self.assertEqual(f.rows["users/official"]["fields"]["coins"],value(18))
        self.assertEqual(f.rows["games/slide"]["fields"]["playCount"],value(42))
        self.assertEqual(f.rows["games/slide"]["fields"]["status"],value("archived"))
        for g in load(PROPOSAL)["games"]:
            self.assertEqual(f.rows["games/"+g["id"]]["fields"]["ownerUid"],value("official"))
            self.assertEqual(f.rows["games/"+g["id"]+"/versions/1"]["fields"]["authorUid"],value("official"))
        self.assertEqual(plan(f,"official",account,2000),([],0,0))
    def test_conflict_never_overwrites(self):
        f=Fake();f.put("uniqueUsernames/kiro",{"uid":"other"})
        with self.assertRaisesRegex(RuntimeError,"Official username belongs"):plan(f,"official",{"email":"official@example.com"},1000)
        f=Fake();f.put("games/sudoku",{"title":"Unrelated"})
        with self.assertRaisesRegex(RuntimeError,"Conflict"):plan(f,"official",{"email":"official@example.com"},1000)
    def test_reject_wrong_account(self):
        f=Fake()
        with self.assertRaisesRegex(RuntimeError,"must first complete"):plan(f,"official",{"email":"different@example.com"},1000)
if __name__=="__main__":unittest.main()
