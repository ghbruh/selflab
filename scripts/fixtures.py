"""Prepare optional importer fixtures in an empty directory outside the repo."""
import csv
from datetime import datetime, timedelta
from pathlib import Path
from sys import argv
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
WHOOP = (
    "https://raw.githubusercontent.com/tanarchytan/whoop-dataset/"
    "c876653515c5e264e27f565a8acb66803303e4c2/contributions/4.0/user-69-7e79/"
)


def apple_xml():
    # Keep the Fitbit totals intact. Times and sleep stages are invented.
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<HealthData locale="en_US">']

    def record(kind, start, end, value, unit=""):
        lines.append(
            f'  <Record type="{kind}" sourceName="Test Watch" '
            f'startDate="{start:%Y-%m-%d %H:%M:%S} +0700" '
            f'endDate="{end:%Y-%m-%d %H:%M:%S} +0700" value="{value}"{unit}/>'
        )

    with (ROOT / "src/engine/fitbit.csv").open(encoding="utf-8") as source:
        for day in csv.DictReader(source):
            wake = datetime.fromisoformat(day["date"] + "T07:00:00")
            bed = wake - timedelta(minutes=int(day["in_bed_minutes"]))
            sleep = wake - timedelta(minutes=int(day["sleep_minutes"]))
            stage2 = sleep + timedelta(minutes=80)
            stage3 = sleep + timedelta(minutes=120)
            for name, start, end in [
                ("InBed", bed, wake), ("AsleepCore", sleep, stage2),
                ("AsleepDeep", stage2, stage3), ("AsleepREM", stage3, wake),
            ]:
                record("HKCategoryTypeIdentifierSleepAnalysis", start, end,
                       "HKCategoryValueSleepAnalysis" + name)
            record("HKQuantityTypeIdentifierStepCount", wake, wake + timedelta(minutes=5),
                   day["steps"], ' unit="count"')
    lines.append("</HealthData>")
    return "\n".join(lines)


def main():
    if len(argv) != 2:
        raise SystemExit("Usage: python3 scripts/fixtures.py EMPTY_DIRECTORY")
    folder = Path(argv[1]).resolve()
    if folder == ROOT or ROOT in folder.parents:
        raise SystemExit("Use a folder outside the project to keep public WHOOP data out of Git.")
    folder.mkdir(parents=True, exist_ok=True)
    if any(folder.iterdir()):
        raise SystemExit("Please choose an empty directory.")
    files = {"export.xml": apple_xml().encode("utf-8")}
    for filename in ["sleeps.csv", "physiological_cycles.csv"]:
        with urlopen(WHOOP + filename, timeout=30) as response:
            files[filename] = response.read()
    for name, data in files.items():
        with (folder / name).open("xb") as file:
            file.write(data)


if __name__ == "__main__":
    main()
