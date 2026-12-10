import unittest
from admin import load,SCHEMA,SEED,INDEXES,desired_docs,validate,index_signature,value
class SchemaTests(unittest.TestCase):
    def setUp(self):
        self.schema=load(SCHEMA);self.seed=load(SEED);self.indexes=load(INDEXES)
    def test_all_logical_entities(self):
        entities=self.schema["entities"]
        self.assertEqual(len(entities),37)
        self.assertEqual(len({e["entity"] for e in entities}),37)
        self.assertEqual(len({e["path"] for e in entities}),37)
        self.assertEqual(len({e["domain"] for e in entities}),6)
        for e in entities:
            self.assertEqual(len(e["path"].split("/"))%2,0)
            self.assertTrue(e["fields"] and e["integrity"] and e["key"])
            for key, target in e["references"].items():
                self.assertIn(target.split(" ")[0].rstrip("?").removesuffix("[]"),{x["entity"] for x in entities})
    def test_seed(self):
        docs=desired_docs(self.schema,self.seed,1000)
        self.assertEqual(len(self.seed["games"]),15)
        self.assertEqual(len(docs),len(self.seed["categories"])+31)
        for g in self.seed["games"]:
            row=docs["games/"+g["id"]]
            self.assertEqual(row["activeVersionId"],"1")
            self.assertEqual(row["status"],"approved")
            self.assertIn("gameCategories/"+row["categoryId"],docs)
            self.assertEqual(docs["games/"+g["id"]+"/versions/1"]["config"],g["config"])
        self.assertFalse(any(p.startswith("users/") for p in docs))
    def test_reject_invalid_data(self):
        row=desired_docs(self.schema,self.seed,1000)["games/slide"]
        with self.assertRaises(ValueError): validate(self.schema,"game",{**row,"playCount":-1})
        with self.assertRaises(ValueError): validate(self.schema,"game",{**row,"status":"unknown"})
        with self.assertRaises(ValueError): validate(self.schema,"game",{**row,"extra":1})
    def test_index_definitions(self):
        idx=self.indexes["indexes"]
        self.assertEqual(len(idx),16)
        self.assertEqual(len({(i["collectionGroup"],index_signature(i)) for i in idx}),16)
        for i in idx: self.assertGreaterEqual(len(i["fields"]),2)
    def test_firestore_encoding(self):
        self.assertEqual(value(0),{"integerValue":"0"})
        self.assertEqual(value(False),{"booleanValue":False})
        self.assertEqual(value(None),{"nullValue":None})
    def test_audit_never_overwrites_conflicts(self):
        from admin import inventory
        docs=desired_docs(self.schema,self.seed,1000)
        class Fake:
            def get_doc(self,path):
                if path=="games/slide": return {"fields":{"title":value("different")}}
                if path=="gameCategories/puzzle": return {"fields":{k:value(v) for k,v in docs[path].items()}}
                return None
            def index_list(self,group): return []
        missing,conflicts,existing,planned,ready,building=inventory(Fake(),docs,self.indexes)
        self.assertEqual(conflicts,["games/slide"])
        self.assertEqual(existing,["gameCategories/puzzle"])
        self.assertEqual(len(missing),len(docs)-2)
        self.assertEqual(len(planned),16)
        self.assertEqual((ready,building),(0,0))
    def test_index_inventory_uses_database_scoped_cli_once(self):
        import json
        from unittest.mock import patch
        from admin import Api
        api=Api.__new__(Api)
        api.project="kiro-db28d"
        row={"name":"projects/kiro-db28d/databases/(default)/collectionGroups/games/indexes/example","state":"READY"}
        with patch("admin.subprocess.check_output",return_value=json.dumps([row])) as cli:
            self.assertEqual(api.index_list("games"),[row])
            self.assertEqual(api.index_list("stories"),[])
            cli.assert_called_once()
            self.assertIn("--database=(default)",cli.call_args.args[0])
    def test_http_error_identifies_endpoint_without_body(self):
        import io, urllib.error
        from unittest.mock import patch
        from admin import Api
        api=Api.__new__(Api)
        api.project="test"
        api.base="https://firestore.googleapis.com/v1/projects/test/databases/(default)"
        api.token="not-a-real-token"
        error=urllib.error.HTTPError(api.base,400,"bad request",{},io.BytesIO(b'{"error":{"status":"INVALID_ARGUMENT","message":"private detail"}}'))
        with patch("admin.urllib.request.urlopen",side_effect=error) as request:
            with self.assertRaisesRegex(RuntimeError,r"Firestore GET /documents/games/slide: HTTP 400 \(INVALID_ARGUMENT\)") as caught:
                api.call("GET","/documents/games/slide")
            self.assertNotIn("private detail",str(caught.exception))
            self.assertEqual(request.call_args.args[0].get_header("X-goog-user-project"),"test")
if __name__=="__main__": unittest.main()
