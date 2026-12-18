"""Derive the shared app version from a timestamped release tag."""

import argparse
import datetime
import re

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("tag")
args = parser.parse_args()

if not re.fullmatch(r"v[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{2}", args.tag):
    parser.error("Expected a release tag in vYYYY-MM-DD-HH-MM format")
try:
    timestamp = datetime.datetime.strptime(args.tag, "v%Y-%m-%d-%H-%M")
except ValueError:
    parser.error("The release tag must contain a valid date and time")

print(f"{timestamp.year}.{timestamp.month}.{timestamp.day}")
