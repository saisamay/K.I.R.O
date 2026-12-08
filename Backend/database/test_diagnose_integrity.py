import unittest
from diagnose_integrity import classify,rules_classification

class DiagnosticsTests(unittest.TestCase):
    def test_legacy_is_not_assumed_orphan(self):
        report=classify({"a":{"coins":0},"b":{}},{"a":{"emailVerified":True}})
        self.assertEqual(report["profileClasses"],{"legacy_or_incomplete_auth_verified":1,"legacy_or_incomplete_auth_missing":1})
        self.assertEqual(report["diagnosticCounts"]["legacy_balance_absent"],1)
        self.assertEqual(report["diagnosticCounts"]["legacy_balance_valid"],1)
    def test_rules_comparison(self):
        expected="match /{document=**} { allow read, write: if false; }"
        self.assertEqual(rules_classification([{"content":"// comment\n"+expected}],expected),"same_deny_all_after_comment_whitespace_normalization")
        self.assertEqual(rules_classification([{"content":expected.replace("false","true")}],expected),"different_requires_rules_review")
if __name__=="__main__":unittest.main()
