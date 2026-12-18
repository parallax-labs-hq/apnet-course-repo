# Lab 4 Tools: Practice Traffic Data and the Anomaly Detector

Two short Python scripts for [Lab 4](lab-04-how-machine-learning-watches-the-network.md). They run on a lab computer or a Raspberry Pi, entirely offline. The detector is an **AI-enabled detection tool** in the sense of the AI type list: it uses machine learning (an open-source library) to learn normal traffic and flag anomalies.

**Setup (teacher):** Python 3 with `pandas` and `scikit-learn` installed (`pip install pandas scikit-learn`). Save both scripts in one folder.

**Data:** the first script makes **made-up** traffic summaries (one row per device per 10-minute window). Teachers who want to use real lab traffic can export the same columns from the lab network only, following the [lab safety rules](../../../course-guide/lab-safety-and-setup.md). Never use traffic from the school network.

## make_lab_flows.py

```python
"""make_lab_flows.py: make practice traffic data for Lab 4 (made-up, no real traffic).

Writes two files:
  normal_week.csv  - one week of "normal" lab traffic summaries (training data)
  test_day.csv     - one new day with a few unusual events mixed in (to check)

Each row summarizes one device's traffic for one 10-minute window.
"""
import csv
import random

random.seed(7)
DEVICES = ["PC-01", "PC-02", "PC-03", "PC-04", "PRINTER-1", "MEDIA-PI", "CAM-1"]
FIELDS = ["window", "device", "hour", "mb_sent", "mb_received", "connections",
          "distinct_ports", "failed_logins"]


def normal_row(day, hour, minute, device):
    """Traffic that looks like a normal school day in the lab."""
    school_hours = 8 <= hour < 15
    if device == "CAM-1":  # cameras stream all day at a steady rate
        sent, recv, conns, ports = random.gauss(45, 4), random.gauss(1, 0.3), random.randint(1, 3), 1
    elif device == "PRINTER-1":
        busy = school_hours and random.random() < 0.3
        sent, recv, conns, ports = random.gauss(0.5, 0.2), random.gauss(6 if busy else 0.2, 1), random.randint(0, 4), 2
    elif device == "MEDIA-PI":
        busy = school_hours and random.random() < 0.5
        sent, recv, conns, ports = random.gauss(30 if busy else 0.5, 5), random.gauss(1, 0.3), random.randint(0, 6), 2
    else:  # student PCs: busy in class, quiet at night
        sent = random.gauss(8 if school_hours else 0.3, 2)
        recv = random.gauss(40 if school_hours else 0.5, 8)
        conns = random.randint(10, 40) if school_hours else random.randint(0, 3)
        ports = random.randint(2, 5) if school_hours else random.randint(0, 2)
    failed = 1 if random.random() < 0.02 else 0  # an occasional typo
    return {"window": f"day{day}-{hour:02d}:{minute:02d}", "device": device, "hour": hour,
            "mb_sent": round(max(sent, 0), 2), "mb_received": round(max(recv, 0), 2),
            "connections": conns, "distinct_ports": ports, "failed_logins": failed}


def write(path, rows):
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)


week = [normal_row(d, h, m, dev) for d in range(1, 6) for h in range(24) for m in (0, 10, 20, 30, 40, 50) for dev in DEVICES]
write("normal_week.csv", week)

day = [normal_row(6, h, m, dev) for h in range(24) for m in (0, 10, 20, 30, 40, 50) for dev in DEVICES]
events = [
    # true alarms
    {"window": "day6-02:10", "device": "PC-03", "hour": 2, "mb_sent": 950.0, "mb_received": 2.0, "connections": 4, "distinct_ports": 1, "failed_logins": 0},
    {"window": "day6-10:20", "device": "PC-02", "hour": 10, "mb_sent": 3.0, "mb_received": 1.5, "connections": 480, "distinct_ports": 300, "failed_logins": 0},
    {"window": "day6-13:40", "device": "CAM-1", "hour": 13, "mb_sent": 44.0, "mb_received": 1.0, "connections": 60, "distinct_ports": 3, "failed_logins": 25},
    # a false alarm: unusual but harmless (a scheduled media library update)
    {"window": "day6-21:00", "device": "MEDIA-PI", "hour": 21, "mb_sent": 1.0, "mb_received": 700.0, "connections": 2, "distinct_ports": 1, "failed_logins": 0},
]
for e in events:
    idx = next(i for i, r in enumerate(day) if r["window"] == e["window"] and r["device"] == e["device"])
    day[idx] = e
write("test_day.csv", day)
print(len(week), "training rows,", len(day), "test rows")
```

## watch_network.py

```python
"""watch_network.py: a small machine-learning anomaly detector for Lab 4.

It learns what "normal" traffic looks like for each device from
normal_week.csv, then flags windows in test_day.csv that look unusual.
Unusual is not the same as malicious: every alert still needs a person to check it.

How it works: each 10-minute window becomes a point described by its
features (hour, MB sent and received, connections, ports, failed logins).
The model (Local Outlier Factor) learns how tightly normal points cluster,
then flags new points that sit far from their nearest normal neighbors.

Usage:  python watch_network.py [sensitivity]
        sensitivity = the share of windows the model expects to be unusual
        (default 0.002). Raising it gives more alerts, including more false alarms.
"""
import sys

import numpy as np
import pandas as pd
from sklearn.neighbors import LocalOutlierFactor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

FEATURES = ["hour", "mb_sent", "mb_received", "connections", "distinct_ports", "failed_logins"]
COUNTS = FEATURES[1:]  # big values: compare them on a log scale
sensitivity = float(sys.argv[1]) if len(sys.argv) > 1 else 0.002


def prepare(rows):
    x = rows[FEATURES].astype(float).copy()
    x[COUNTS] = np.log1p(x[COUNTS])
    return x


train = pd.read_csv("normal_week.csv")
test = pd.read_csv("test_day.csv")

alerts = []
for device, rows in test.groupby("device"):  # a camera and a student PC have different "normals"
    model = make_pipeline(StandardScaler(),
                          LocalOutlierFactor(n_neighbors=20, novelty=True, contamination=sensitivity))
    model.fit(prepare(train[train.device == device]))
    scores = model.decision_function(prepare(rows))  # below 0 = unusual; lower = more unusual
    for (_, row), score in zip(rows.iterrows(), scores):
        if score < 0:
            alerts.append((score, row))

alerts.sort(key=lambda a: a[0])
print(f"{len(alerts)} alerts (sensitivity={sensitivity}), most unusual first:\n")
for score, row in alerts:
    print(f"score {score:7.2f}  {row.window:12} {row.device:10} sent={row.mb_sent:7.1f}MB "
          f"recv={row.mb_received:7.1f}MB conns={row.connections:4} ports={row.distinct_ports:4} "
          f"failed_logins={row.failed_logins}")
```

## Answer key (teacher)

The expected output, the true and false alarm sorting and the tuning results are on the private instructor site (AP Networking answer keys, Lab 4), so students can't find them here. To make a fresh set, change the planted events in `make_lab_flows.py` (their times, devices or values), rerun both scripts, and write your own key from the output.
