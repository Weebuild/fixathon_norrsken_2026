"""Tränar "burkknack eller inte" på inspelningarna i data/*.csv (från record_ui.py) och skriver ut C-koden för project.yaml.
Kör: python train.py      (kräver numpy och scikit-learn)
Bara block som sticker upp (samma kandidatgräns som kortet: level > flow_level*2+40) används; burk_prat används bara som test."""
import csv, glob, pathlib
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.metrics import confusion_matrix

POS = "burk"
TEST_ONLY = "burk_prat"
rows = []
for fn in sorted(glob.glob(str(pathlib.Path(__file__).parent / "data" / "*.csv"))):
    rows += list(csv.DictReader(open(fn)))
rows = [r for r in rows if float(r["level"]) > float(r["flow_level"]) * 2 + 40]


def features(r):
    # Samma uträkning måste finnas i firmwaren (aiFeatures i project.yaml).
    b = np.array([float(r[f"b{i}"]) for i in range(8)])
    return np.concatenate([b - b.mean(), [b.mean(), np.log10(float(r["level"]) + 1),
                                          np.log10(float(r["ratio"]) + 0.01), float(r["sharpness"])]])


NAMES = [f"form{i}" for i in range(8)] + ["mean_band", "log_level", "log_ratio", "sharpness"]
train = [r for r in rows if r["label"] != TEST_ONLY]
X = np.array([features(r) for r in train])
y = np.array([r["label"] == POS for r in train])
labels = np.array([r["label"] for r in train])
# grupper = 5 sammanhängande tidsbitar per sort, så att testet inte är grannblock till träningen
groups = np.zeros(len(train), int)
for lab in set(labels):
    idx = np.where(labels == lab)[0]
    groups[idx] = np.arange(len(idx)) * 5 // len(idx)

mu, sd = X.mean(0), X.std(0) + 1e-6
Z = (X - mu) / sd
prob = np.zeros(len(y))
for tr, te in GroupKFold(5).split(Z, y, groups):
    m = LogisticRegression(class_weight="balanced", max_iter=2000).fit(Z[tr], y[tr])
    prob[te] = m.predict_proba(Z[te])[:, 1]
pred = prob > 0.5
print(f"Korsvaliderat (tidsdelat, {len(y)} block): träffsäkerhet {np.mean(pred == y):.3f}")
print("Förväxling [inte burk, burk] x [gissat inte, gissat burk]:\n", confusion_matrix(y, pred))
for lab in sorted(set(labels)):
    k = labels == lab
    print(f"  {lab:9s} {k.sum():4d} block, gissat burk: {pred[k].mean():.0%}")

def events(lab, p, thr, hits):
    # knack = block med <100 ms mellanrum; larm om minst `hits` block i rad har p > thr (som på kortet)
    k = np.where(labels == lab)[0]
    t = np.array([float(train[i]["t"]) for i in k])
    n_ev, n_alarm, run, alarmed = 0, 0, 0, False
    for j in range(len(k)):
        if j == 0 or t[j] - t[j - 1] > 0.1:
            n_ev += 1; run = 0; alarmed = False
        run = run + 1 if p[k[j]] > thr else 0
        if run >= hits and not alarmed:
            alarmed = True; n_alarm += 1
    return n_alarm, n_ev


print("\nPer knack/ljud (larm / antal), olika gränser:")
for thr in (0.5, 0.7, 0.8, 0.9):
    for hits in (1, 2):
        print(f"  p>{thr} hits {hits}: " + "  ".join(f"{lab} {a}/{n}" for lab in sorted(set(labels)) for a, n in [events(lab, prob, thr, hits)]))

m = LogisticRegression(class_weight="balanced", max_iter=2000).fit(Z, y)
test = [r for r in rows if r["label"] == TEST_ONLY]
if test:
    p = m.predict_proba((np.array([features(r) for r in test]) - mu) / sd)[:, 1]
    print(f"  {TEST_ONLY} (bara test) {len(test)} block, gissat burk: {np.mean(p > 0.5):.0%}")

w = m.coef_[0] / sd
b = m.intercept_[0] - np.sum(m.coef_[0] * mu / sd)
print("\nVikter:", ", ".join(f"{n}={v:+.2f}" for n, v in zip(NAMES, w)))
print("\n// --- klistra in i project.yaml ---")
print("static const float aiW[12] = {" + ", ".join(f"{v:.5f}f" for v in w) + "};")
print(f"static const float aiB = {b:.5f}f;")
