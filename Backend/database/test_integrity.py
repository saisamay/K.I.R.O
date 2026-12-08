import hashlib
import unittest
from integrity import check, rules_match_expected

class IntegrityTests(unittest.TestCase):
    def setUp(self):
        self.u={"uid":"one","email":"one@example.com","username":"one","coins":0,"accountStatus":"active","onboardingComplete":True,"firstName":"First","lastName":"Last"}
        self.key=hashlib.sha256(self.u["email"].encode()).hexdigest()
        self.users={"one":self.u}
        self.emails={self.key:{"uid":"one"}}
        self.names={"one":{"uid":"one"}}
    def test_consistent_identity(self):
        self.assertEqual(check(self.users,self.emails,self.names,{"one":{"uid":"one","status":"pending"}}),{})
    def test_bad_reservation_and_negative_balance(self):
        self.u["coins"]=-1
        self.names["one"]["uid"]="other"
        issues=check(self.users,self.emails,self.names,{})
        self.assertEqual(issues["invalid_coin_balance"],1)
        self.assertEqual(issues["username_reservation_mismatch"],1)
    def test_orphan_and_creator_mismatch(self):
        self.emails["orphan"]={"uid":"other"}
        issues=check(self.users,self.emails,self.names,{"other":{"uid":"other","status":"invalid"}})
        self.assertEqual(issues["orphan_or_wrong_email_reservation"],1)
        self.assertEqual(issues["creator_identity_mismatch"],1)
        self.assertEqual(issues["invalid_creator_status"],1)
    def test_verified_rules_comment_and_blank_line_difference(self):
        from admin import HERE
        expected=(HERE.parent/"firestore.rules").read_text()
        deployed="\n".join(line for line in expected.splitlines() if not line.lstrip().startswith("//")).replace("rules_version = '2';","rules_version = '2';\n")
        self.assertTrue(rules_match_expected([{"content":deployed}],expected))
        self.assertFalse(rules_match_expected([{"content":deployed.replace("if false","if true")}],expected))
        self.assertFalse(rules_match_expected([{"content":deployed},{"content":deployed}],expected))
        self.assertFalse(rules_match_expected([{"content":deployed.replace("if false","if fal se")}],expected))
if __name__=="__main__":unittest.main()
