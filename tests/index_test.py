import importlib.util
import unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('index_folders', Path(__file__).resolve().parents[1] / 'scripts/index_folders.py')
scanner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanner)


class Parsing(unittest.TestCase):
    def test_examples(self):
        for folder, number, name, first, last in [
            ('1 Лечсанупр 1-4','1','Лечсанупр',1,4),
            ('2 Прима плюс Лицей 31 5-7','2','Прима плюс Лицей 31',5,7),
            ('3 Агроорганик КТП-160 8-14','3','Агроорганик КТП-160',8,14),
            ('4 УБК Ел.инстр. 15','4','УБК Ел.инстр.',15,15),
            ('7 ТОВ УБК 19-54 (дубль)','7','ТОВ УБК',19,54),
            ('8 АТ Полтавахолод СЕС 55','8','АТ Полтавахолод СЕС',55,55),
            ('23 Полтава Холод 206-211','23','Полтава Холод',206,211),
            ('24 АТ Полтаваоблбуд Гаражна, 7 212-214','24','АТ Полтаваоблбуд Гаражна, 7',212,214),
            ('25 НВПП Еко-центр ЕВР 215-217','25','НВПП Еко-центр ЕВР',215,217),
            ('26 ДиканькаМлин-0,4 кВ 218-221','26','ДиканькаМлин-0,4 кВ',218,221),
            ('108 ПСП Глобал-Инвест 140-142','108','ПСП Глобал-Инвест',140,142)
        ]:
            with self.subTest(folder=folder):
                r = scanner.parse('2025', folder)
                self.assertEqual((r['objectNumber'], r['displayName'], r['first'], r['last'], r['count']),
                                 (number, name, first, last, last-first+1))
                self.assertEqual(r['original'], folder)
                self.assertNotEqual(r['id'], scanner.parse('2024',folder)['id'])

    def test_irregular(self):
        self.assertEqual(len(scanner.parse(2024,'Без номера')['warnings']),2)
        self.assertEqual(scanner.parse(2024,'1 А 2 (дубль)')['annotation'],'(дубль)')
