"""Treino v4 do late game no Colab (auditoria de 01/12/2026: T1, T3, T4, T6; pré-registro 05).

Executado pelo notebook `riftlab-late-v4-treino-colab.ipynb` a partir do pacote auditado. Cada
etapa grava o resultado no registro persistente (Drive) e é pulada quando já concluída:

1. fumaça: recorte de treino e validação (nenhuma linha de teste), 20 árvores, as duas perdas;
   decide o dispositivo (GPU; CPU só se a GPU recusar);
2. treino de cada função de perda (QuerySoftMax, YetiRank) em etapa própria: dano observado por
   campeão (T1), caminho de build (T3), taxa 0,05 e até 4.000 árvores (T4);
3. escolha pela QuerySoftMax da validação do 16.23;
4. teste novo, aberto uma única vez: o candidato nas linhas com dano observado e o v3 publicado
   nas linhas com as notas editoriais (as do treino dele), nas mesmas 2.846 partidas;
5. gate do candidato, gate do v3 no teste novo, comparação pareada e decisão de promoção.

Uso: python run_late_v4.py --root /content/riftlab --journal <pasta do Drive>
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import shutil
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

PATCH = "16.23"
DATA = ".private/dataset"
ROWS = f"{DATA}/late-16.23-v4.jsonl.gz"
EXTRA_PATCH = "16.19"
EXTRA_ROWS = f"{DATA}/late-16.19-v4.jsonl.gz"
TEST_CANDIDATE = f"{DATA}/late-16.23-teste-novo-v4.jsonl.gz"
TEST_PUBLISHED = f"{DATA}/late-16.23-teste-novo-v3.jsonl.gz"
DAMAGE = f"{DATA}/champion-damage-v1.json"
ITEM_EN = ".private/research/data-dragon/item-16.23.1-en_US.json"
EXTRA_ITEM_EN = ".private/research/data-dragon/item-16.19.1-en_US.json"
PUBLISHED = ".private/artifacts/late-16.23-v3-sem-teste"
PREREG_NAME = "validation/sprint-15/MVP/05-pre-registro-v4.md"
PREREG = ".private/" + PREREG_NAME
SERVING_ELO = "MASTER_PLUS"
LOSSES = ("QuerySoftMax", "YetiRank")
ARTIFACT_FILES = (
    "model.cbm",
    "prior.json",
    f"prior-{EXTRA_PATCH}.json",
    "metadata.json",
    "validation-report.json",
    "champion-damage.json",
)
SMOKE_LIMITS = {"train": 1500, "validation": 400}  # por patch; nenhuma linha de teste


def log(message: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {message}", flush=True)


def cc(root: Path, journal: Path, name: str, *args: str) -> None:
    """`cc late <args>` num subprocesso, com o log em tempo real e salvo no registro."""
    env = {**os.environ, "PYTHONPATH": str(root / "backend" / "src"), "PYTHONUNBUFFERED": "1"}
    command = [sys.executable, "-c", "from riftlab.cli.late import late_app; late_app()", *args]
    path = journal / f"{name}.log"
    with (
        path.open("a") as output,
        subprocess.Popen(
            command,
            cwd=root / "backend",
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        ) as process,
    ):
        assert process.stdout is not None
        for line in process.stdout:
            print(line, end="", flush=True)
            output.write(line)
            output.flush()
    if process.returncode != 0:
        raise SystemExit(f"etapa {name} falhou (código {process.returncode}); ver {path}")


def train_args(root: Path, rows: Path, extra_rows: Path, output: Path) -> list[str]:
    return [
        "train",
        *("--rows", str(rows), "--item-json", str(root / ITEM_EN), "--patch", PATCH),
        *("--output-dir", str(output), "--serving-elo", SERVING_ELO),
        *("--extra-patch", EXTRA_PATCH, "--extra-rows", str(extra_rows)),
        *("--extra-item-json", str(root / EXTRA_ITEM_EN)),
        *("--champion-damage", str(root / DAMAGE), "--path-features"),
    ]


def smoke(root: Path, journal: Path, task_type: str) -> str:
    done = journal / "smoke.json"
    if done.exists():
        return json.loads(done.read_text())["taskType"]
    folder = root / ".private" / "runtime" / "smoke"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    counts: Counter[str] = Counter()
    subsets: dict[str, Path] = {}
    for patch, path in ((PATCH, ROWS), (EXTRA_PATCH, EXTRA_ROWS)):
        subsets[patch] = folder / f"rows-{patch}.jsonl.gz"
        with gzip.open(root / path, "rt") as source, gzip.open(subsets[patch], "wt") as target:
            for line in source:
                split = json.loads(line)["split"]
                key = f"{patch}:{split}"
                if split in SMOKE_LIMITS and counts[key] < SMOKE_LIMITS[split]:
                    counts[key] += 1
                    target.write(line)
                if all(counts[f"{patch}:{k}"] >= v for k, v in SMOKE_LIMITS.items()):
                    break
    chosen = task_type
    for attempt in [task_type, "CPU"] if task_type == "GPU" else [task_type]:
        out = folder / f"artifact-{attempt.lower()}"
        try:
            cc(
                root,
                journal,
                f"smoke-{attempt.lower()}",
                *train_args(root, subsets[PATCH], subsets[EXTRA_PATCH], out),
                *("--iterations", "20", "--task-type", attempt, "--threads", "2"),
                *("--loss", ",".join(LOSSES)),
            )
            chosen = attempt
            break
        except SystemExit as exc:
            log(f"fumaça em {attempt} falhou: {exc}")
            if attempt == "CPU" or task_type != "GPU":
                raise
    report = json.loads(
        (folder / f"artifact-{chosen.lower()}" / "validation-report.json").read_text()
    )
    done.write_text(
        json.dumps(
            {
                "taskType": chosen,
                "rows": dict(counts),
                "grid": report["grid"],
                "validationDecisions": report["validation"]["all"]["decisions"],
            }
        )
    )
    log(f"fumaça concluída; dispositivo do treino: {chosen}")
    return chosen


def train(root: Path, journal: Path, task_type: str, loss: str) -> None:
    saved = journal / f"artifact-{loss}"
    if (saved / "model.cbm").exists() and (saved / "validation-report.json").exists():
        log(f"treino {loss} já concluído neste registro; pulando")
        return
    local = root / ".private" / "artifacts" / f"late-16.23-v4-{loss}"
    shutil.rmtree(local, ignore_errors=True)  # treino interrompido recomeça do zero
    started = time.time()
    cc(
        root,
        journal,
        f"train-{loss}",
        *train_args(root, root / ROWS, root / EXTRA_ROWS, local),
        *("--top-k", "30", "--depth", "6", "--learning-rate", "0.05"),
        *("--iterations", "4000", "--od-wait", "100", "--loss", loss),
        *("--task-type", task_type, "--threads", str(os.cpu_count() or 2)),
    )
    saved.mkdir(parents=True, exist_ok=True)
    for name in ARTIFACT_FILES:
        shutil.copy2(local / name, saved / name)
    log(f"treino {loss} concluído em {round((time.time() - started) / 60, 1)} min")


def choose(journal: Path) -> str:
    done = journal / "escolha.json"
    if done.exists():
        return str(json.loads(done.read_text())["loss"])
    scores = {}
    for loss in LOSSES:
        grid = json.loads((journal / f"artifact-{loss}" / "validation-report.json").read_text())
        scores[loss] = grid["grid"][0]
    best = min(LOSSES, key=lambda name: scores[name]["validationQuerySoftMax"])
    done.write_text(json.dumps({"loss": best, "grid": scores}, indent=1))
    log(f"escolhido pela QuerySoftMax da validação: {best}")
    return best


def restore(journal: Path, name: str, target: Path, files: tuple[str, ...]) -> Path:
    target.mkdir(parents=True, exist_ok=True)
    for file in files:
        if not (target / file).exists():
            shutil.copy2(journal / name / file, target / file)
    return target


def test_once(root: Path, journal: Path, loss: str) -> None:
    reports = journal / "teste"
    if (reports / "v3" / "test-report.json").exists():
        log("teste novo já aberto e concluído neste registro; reaproveitando os relatórios")
        return
    if (journal / "TEST_STARTED").exists():
        raise SystemExit(
            "o teste novo começou numa sessão anterior e não deixou os relatórios: não reabrir; "
            "devolver o ZIP de resultados para revisão (os logs mostram até onde foi)"
        )
    candidate = restore(
        journal,
        f"artifact-{loss}",
        root / ".private" / "artifacts" / "late-16.23-v4",
        ARTIFACT_FILES,
    )
    published = root / PUBLISHED
    # Marca no Drive ANTES de abrir: se a sessão cair no meio, o teste não é reaberto às cegas.
    (journal / "TEST_STARTED").write_text(json.dumps({"startedAt": time.time(), "loss": loss}))
    for name, artifact, rows in (
        ("v4", candidate, TEST_CANDIDATE),
        ("v3", published, TEST_PUBLISHED),
    ):
        folder = reports / name
        folder.mkdir(parents=True, exist_ok=True)
        decisions = root / ".private" / "runtime" / f"decisoes-{name}.jsonl.gz"
        decisions.unlink(missing_ok=True)
        cc(
            root,
            journal,
            f"test-{name}",
            "evaluate-test",
            *("--rows", str(root / rows), "--item-json", str(root / ITEM_EN)),
            *("--patch", PATCH, "--artifact", str(artifact)),
            *("--preregistration", str(root / PREREG)),
            *("--decisions-output", str(decisions)),
        )
        shutil.copy2(artifact / "TEST_OPENED", folder / "TEST_OPENED")
        shutil.copy2(decisions, folder / "decisoes.jsonl.gz")
        shutil.copy2(artifact / "test-report.json", folder / "test-report.json")


def decide(root: Path, journal: Path, loss: str) -> None:
    sys.path.insert(0, str(root / "backend" / "src"))
    from riftlab.ml.late_eval import paired
    from riftlab.ml.late_gate import decide_gate, decide_promotion, prior_ordinals

    reports = journal / "teste"
    candidate = json.loads((reports / "v4" / "test-report.json").read_text())
    published = json.loads((reports / "v3" / "test-report.json").read_text())

    def read(path: Path) -> list[dict]:
        with gzip.open(path, "rt") as handle:
            return [json.loads(line) for line in handle]

    compared = paired(
        read(reports / "v4" / "decisoes.jsonl.gz"), read(reports / "v3" / "decisoes.jsonl.gz")
    )
    (journal / "comparacao.json").write_text(json.dumps(compared, indent=1, sort_keys=True))
    gate = decide_gate(candidate, PREREG_NAME)
    published_gate = decide_gate(published, PREREG_NAME)
    decision = decide_promotion(gate, compared, published_gate)
    decision["loss"] = loss
    decision["priorOrdinals"] = prior_ordinals(candidate)
    (journal / "decisao.json").write_text(json.dumps(decision, indent=1, ensure_ascii=False))
    log(f"decisão: {json.dumps(decision, ensure_ascii=False)}")

    lines: dict = {
        "decisão": decision,
        "escolha": json.loads((journal / "escolha.json").read_text()),
    }
    for name, report in (("v4", candidate), ("v3", published)):
        for slice_name in (
            "all",
            "deviation",
            "ordinal:3",
            "ordinal:4",
            "ordinal:5",
            "ordinal:6",
            "ordinal:5+",
        ):
            if slice_name in report:
                lines[f"teste novo {name} {slice_name}"] = {
                    "decisões": report[slice_name]["decisions"],
                    **{k: round(v, 4) for k, v in report[slice_name]["point"].items()},
                    "ic95": report[slice_name].get("ci95"),
                }
    for slice_name, result in (compared.get("slices") or {}).items():
        lines[f"v4 − v3 {slice_name}"] = {
            "decisões": result["decisions"],
            **{k: round(v, 4) for k, v in result["point"].items()},
            "ic95": result.get("ci95"),
        }
    (journal / "resumo.json").write_text(json.dumps(lines, indent=1, ensure_ascii=False))
    print(json.dumps(lines, indent=1, ensure_ascii=False))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--journal", type=Path, required=True)
    parser.add_argument("--task-type", choices=("GPU", "CPU"), default="GPU")
    args = parser.parse_args()
    args.journal.mkdir(parents=True, exist_ok=True)
    device = smoke(args.root, args.journal, args.task_type)
    for loss in LOSSES:
        train(args.root, args.journal, device, loss)
    loss = choose(args.journal)
    test_once(args.root, args.journal, loss)
    decide(args.root, args.journal, loss)


if __name__ == "__main__":
    main()
