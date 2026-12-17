"""Small two-sheet OOXML integration fixture. Run make index-setup first."""

import datetime
import importlib.util
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.extend([str(root / "private/readers"), str(root / "scripts")])
from extract import workbook


@unittest.skipUnless(
    importlib.util.find_spec("python_calamine"), "make index-setup installs Calamine"
)
class Workbook(unittest.TestCase):
    def test_numeric_date_and_blank_merged_act(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "9 Тест.xlsx"
            ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
            rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            serial = (datetime.date(2026, 12, 17) - datetime.date(1899, 12, 30)).days
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr(
                    "_rels/.rels",
                    f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
                )
                archive.writestr(
                    "xl/workbook.xml",
                    f'<workbook xmlns="{ns}" xmlns:r="{rel}"><sheets><sheet name="Invoice" sheetId="1" r:id="rId1"/><sheet name="Act" sheetId="2" r:id="rId2"/></sheets></workbook>',
                )
                archive.writestr(
                    "xl/_rels/workbook.xml.rels",
                    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                    + "".join(
                        f'<Relationship Id="rId{i}" Type="{rel}/worksheet" Target="worksheets/sheet{i}.xml"/>'
                        for i in [1, 2]
                    )
                    + "</Relationships>",
                )
                archive.writestr(
                    "xl/styles.xml",
                    f'<styleSheet xmlns="{ns}"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>',
                )
                archive.writestr(
                    "xl/worksheets/sheet1.xml",
                    f'<worksheet xmlns="{ns}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Рахунок-фактура №9</t></is></c></row><row r="2"><c r="A2" s="1"><v>{serial}</v></c></row></sheetData></worksheet>',
                )
                archive.writestr(
                    "xl/worksheets/sheet2.xml",
                    f'<worksheet xmlns="{ns}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>АКТ №9 від ______</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>по договору №12 від 06 травня 2015 р.</t></is></c></row></sheetData><mergeCells count="1"><mergeCell ref="A1:D1"/></mergeCells></worksheet>',
                )
            data = workbook(path)
            self.assertEqual(
                data["dates"]["invoice"], dict(kind="FULL", value="2026-12-17")
            )
            self.assertEqual(data["dates"]["act"], dict(kind="BLANK"))
            self.assertEqual(
                data["dates"]["contract"], dict(kind="FULL", value="2015-05-06")
            )
            self.assertEqual(data["evidence"][1]["location"], "Act!A1")
