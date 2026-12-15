"""Offline telemetry prototype. Threshold is illustrative, not diagnostic."""
import argparse
import csv
import json
import math
from pathlib import Path

FIELDS = ('timestamp', 'speed', 'rpm', 'coolant')


def read(path):
    with open(path, encoding='utf-8', newline='') as f:
        reader = csv.DictReader(f)
        if tuple(reader.fieldnames or ()) != FIELDS:
            raise ValueError('Expected timestamp,speed,rpm,coolant columns')
        data = []
        for line, row in enumerate(reader, 2):
            try:
                if None in row:
                    raise ValueError
                point = dict(zip(FIELDS, (float(row[k]) for k in FIELDS)))
                if not all(map(math.isfinite, point.values())) or any(point[k] < 0 for k in FIELDS[:3]):
                    raise ValueError
                if data and point['timestamp'] <= data[-1]['timestamp']:
                    raise ValueError
            except (ValueError, TypeError):
                raise ValueError(f'Invalid reading or non-increasing time at line {line}') from None
            data.append(point)
    if not data:
        raise ValueError('CSV contains no readings')
    return data


def alerts(data):
    start = previous = None
    active = False
    result = []
    for p in data:
        t = p['timestamp']
        if previous is not None and t - previous > 2:
            start, active = None, False
        previous = t
        if p['coolant'] < 110:
            start, active = None, False
            continue
        if start is None:
            start = t
        if not active and t - start >= 5:
            result.append({'timestamp': t, 'reason': 'Coolant ≥110 °C for at least 5 s across consecutive samples.'})
            active = True
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('logs', type=Path, nargs='+')
    parser.add_argument('-o', '--output', type=Path, required=True)
    args = parser.parse_args()
    try:
        logs = []
        for path in args.logs:
            data = read(path)
            logs.append({'name': path.stem, 'data': data, 'alerts': alerts(data)})
        payload = json.dumps(logs, ensure_ascii=True, allow_nan=False).replace('<', '\\u003c')
        args.output.write_text(Path(__file__).with_name('template.html').read_text(encoding='utf-8').replace('LOG_PAYLOAD', payload), encoding='utf-8')
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(f'{len(logs)} logs · {sum(len(log["alerts"]) for log in logs)} alerts · {args.output}')


if __name__ == '__main__':
    main()
