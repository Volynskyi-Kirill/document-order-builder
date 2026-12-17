import datetime
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from extract import accounting, parse_date, protocol, common


class Extraction(unittest.TestCase):
    def test_calendar(self):
        for text, kind in [
            ("______ 2026 р.", "YEAR_ONLY"),
            ("___", "BLANK"),
            ("", "MISSING"),
            ("31.02.2026", "ERROR"),
            ("____ листопада 2025", "UNSUPPORTED"),
            ("04.05.2024 05.05.2024", "AMBIGUOUS"),
        ]:
            self.assertEqual(parse_date(text)["kind"], kind)
        for text in [
            "05.12.25",
            "«5» декабря 2025 года",
            "“05“ грудня 2025 р.",
            datetime.datetime(2025, 12, 5),
        ]:
            self.assertEqual(parse_date(text), dict(kind="FULL", value="2025-12-05"))

    def test_act(self):
        result = accounting(
            [
                (
                    "А",
                    [
                        ["Рахунок-фактура №9"],
                        [datetime.date(2026, 1, 7)],
                        ["по договору №3 від 01.02.2026"],
                    ],
                ),
                (
                    "Б",
                    [
                        ["АКТ № 9 від __________________ 2026 р."],
                        ["здачі-прийняття робіт (надання послуг)"],
                        ["по договору №12 від 06 травня 2025 р."],
                    ],
                ),
            ]
        )
        self.assertEqual(result["numbers"], dict(invoice="9", act="9", contract="12"))
        self.assertEqual(
            result["dates"],
            dict(
                invoice=parse_date("07.01.2026"),
                act=dict(kind="YEAR_ONLY", year=2026),
                contract=parse_date("06.05.2025"),
            ),
        )
        self.assertEqual(result["evidence"][0]["location"], "А!A2")
        result = accounting(
            [
                (
                    "A",
                    [
                        ["АКТ №1 від ____"],
                        ["по договору №1 від 05.05.2025"],
                        ["по договору №2 від 01.02.2025"],
                    ],
                )
            ]
        )
        self.assertEqual(result["dates"]["act"]["kind"], "BLANK")
        self.assertEqual(result["dates"]["contract"]["kind"], "AMBIGUOUS")

    def test_merged(self):
        result = accounting(
            [
                (
                    "Merged",
                    [
                        ["АКТ № 02", "", "", "від 28.05.2012 р."],
                        ["по договору № 02 від 27.04.2012."],
                    ],
                )
            ]
        )
        self.assertEqual(result["dates"]["act"], parse_date("28.05.2012"))
        self.assertEqual(result["dates"]["contract"], parse_date("27.04.2012"))

    def test_protocol(self):
        header = "Видане|13 вересня 2024 р.|Чинне до|12 вересня 2027 р.\nПротокол №42, аркуш 1\n"
        result = protocol(header + "перевірки ізоляції:\t„05” грудня 2025 року\n2000")
        self.assertEqual(result["dates"]["measurement"], parse_date("05.12.2025"))
        self.assertEqual(protocol(header)["dates"]["measurement"]["kind"], "MISSING")
        self.assertEqual(
            protocol(header + "05.12.2025\n06.12.2025")["dates"]["measurement"]["kind"],
            "AMBIGUOUS",
        )
        self.assertEqual(
            common([parse_date(""), parse_date("01.02.2026")])["kind"], "AMBIGUOUS"
        )
