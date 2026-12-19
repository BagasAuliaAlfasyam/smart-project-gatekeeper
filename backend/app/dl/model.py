"""Model Deep Learning: Multi-Layer Perceptron (PyTorch) multikelas untuk data tabular.

Dilatih dengan early stopping pada validation set (macro AUC OvR). Disimpan sebagai
satu file .pt berisi bobot, arsitektur, daftar kelas, dan parameter standardisasi
sehingga bisa dimuat ulang di serving tanpa kode training.
"""
from __future__ import annotations

import copy
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import roc_auc_score
from torch import nn


class MLP(nn.Module):
    def __init__(self, n_in: int, hidden: list[int], dropout: float, n_classes: int):
        super().__init__()
        layers: list[nn.Module] = []
        prev = n_in
        for h in hidden:
            layers += [nn.Linear(prev, h), nn.BatchNorm1d(h), nn.ReLU(), nn.Dropout(dropout)]
            prev = h
        layers.append(nn.Linear(prev, n_classes))   # logit per kelas; softmax ada di loss / predict_proba
        self.net = nn.Sequential(*layers)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class DLClassifier:
    """Pembungkus MLP dengan antarmuka mirip scikit-learn (fit / predict_proba)."""

    def __init__(self, params: dict, classes: list[str], seed: int = 42, class_weight: bool = True):
        self.params = params
        self.classes = list(classes)
        self.seed = seed
        self.class_weight = class_weight   # loss berbobot kelas (mode penyeimbangan class_weight)
        self.model: MLP | None = None
        self.mean_: np.ndarray | None = None
        self.std_: np.ndarray | None = None
        self.fill_: np.ndarray | None = None
        self.history: list[dict] = []
        self.best_epoch = 0

    def _prep(self, X: np.ndarray) -> torch.Tensor:
        X = np.where(np.isnan(X), self.fill_, X)
        return torch.tensor((X - self.mean_) / self.std_, dtype=torch.float32)

    def fit(self, X_tr: np.ndarray, y_tr: np.ndarray, X_val: np.ndarray, y_val: np.ndarray):
        torch.manual_seed(self.seed)
        np.random.seed(self.seed)
        p, k = self.params, len(self.classes)
        self.fill_ = np.nanmedian(X_tr, axis=0)
        X_filled = np.where(np.isnan(X_tr), self.fill_, X_tr)
        self.mean_ = X_filled.mean(axis=0)
        self.std_ = X_filled.std(axis=0) + 1e-6

        xt, yt = self._prep(X_tr), torch.tensor(y_tr, dtype=torch.long)
        xv = self._prep(X_val)
        self.model = MLP(xt.shape[1], p["hidden_layers"], p["dropout"], k)
        counts = np.bincount(y_tr, minlength=k).clip(min=1)
        class_weights = torch.tensor(len(y_tr) / (k * counts), dtype=torch.float32) if self.class_weight else None
        loss_fn = nn.CrossEntropyLoss(weight=class_weights)
        opt = torch.optim.AdamW(self.model.parameters(), lr=p["lr"], weight_decay=p["weight_decay"])

        best_auc, best_state, wait = -1.0, None, 0
        gen = torch.Generator().manual_seed(self.seed)
        for epoch in range(p["max_epochs"]):
            self.model.train()
            perm = torch.randperm(len(xt), generator=gen)
            total = 0.0
            for i in range(0, len(xt), p["batch_size"]):
                idx = perm[i : i + p["batch_size"]]
                if len(idx) < 2:   # BatchNorm butuh >1 sampel
                    continue
                opt.zero_grad()
                loss = loss_fn(self.model(xt[idx]), yt[idx])
                loss.backward()
                opt.step()
                total += loss.item() * len(idx)
            self.model.eval()
            with torch.no_grad():
                val_prob = torch.softmax(self.model(xv), dim=1).numpy()
            val_auc = roc_auc_score(y_val, val_prob, multi_class="ovr", average="macro", labels=range(k))
            self.history.append({"epoch": epoch + 1, "train_loss": total / len(xt), "val_auc": float(val_auc)})
            if val_auc > best_auc + 1e-4:
                best_auc, best_state, wait, self.best_epoch = val_auc, copy.deepcopy(self.model.state_dict()), 0, epoch + 1
            else:
                wait += 1
                if wait >= p["patience"]:
                    break
        self.model.load_state_dict(best_state)
        self.model.eval()
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        with torch.no_grad():
            logits = self.model(self._prep(np.asarray(X, dtype=float)))
        return torch.softmax(logits, dim=1).numpy()

    def save(self, path: Path) -> None:
        torch.save(
            {
                "state_dict": self.model.state_dict(),
                "params": self.params,
                "classes": self.classes,
                "n_in": len(self.mean_),
                "mean": self.mean_,
                "std": self.std_,
                "fill": self.fill_,
                "best_epoch": self.best_epoch,
            },
            path,
        )

    @classmethod
    def load(cls, path: Path) -> "DLClassifier":
        ckpt = torch.load(path, weights_only=False)
        obj = cls(ckpt["params"], ckpt["classes"])
        obj.mean_, obj.std_, obj.fill_ = ckpt["mean"], ckpt["std"], ckpt["fill"]
        obj.best_epoch = ckpt["best_epoch"]
        obj.model = MLP(ckpt["n_in"], ckpt["params"]["hidden_layers"], ckpt["params"]["dropout"], len(obj.classes))
        obj.model.load_state_dict(ckpt["state_dict"])
        obj.model.eval()
        return obj
