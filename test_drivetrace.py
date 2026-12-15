import tempfile
import unittest
from pathlib import Path

from drivetrace import alerts, read

SAMPLES = Path(__file__).resolve().parent / "samples"


class DrivingTest(unittest.TestCase):
    def test_normal(self):
        self.assertEqual(alerts(read(SAMPLES / 'normal_drive.csv')), [])

    def test_alert(self):
        a = alerts(read(SAMPLES / 'overheat_demo.csv'))
        self.assertEqual([e['timestamp'] for e in a], [9])

    def test_transient(self):
        self.assertEqual(alerts([{'timestamp': i, 'coolant': 112 if i < 4 else 100} for i in range(8)]), [])

    def test_data_gap(self):
        self.assertEqual(alerts([{'timestamp': i, 'coolant': 112} for i in (0, 1, 2, 5, 6)]), [])

    def test_invalid(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'bad.csv'
            for row in ('1,20,2000,NaN', '0,20,2000,100', '2,20,2000,100,extra'):
                p.write_text('timestamp,speed,rpm,coolant\n0,10,1000,90\n' + row)
                with self.assertRaisesRegex(ValueError, 'line 3'):
                    read(p)


if __name__ == '__main__':
    unittest.main()
