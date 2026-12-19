"""Small spatial corner model: local heatmaps anchored at proposed corners."""
import torch
from torch import nn
from torch.nn import functional as F


def block(a, b):
    return nn.Sequential(nn.Conv2d(a, b, 3, padding=1), nn.GroupNorm(4, b), nn.SiLU(),
                         nn.Conv2d(b, b, 3, padding=1), nn.GroupNorm(4, b), nn.SiLU())


class DenseRefiner(nn.Module):
    def __init__(self):
        super().__init__()
        self.enc1 = block(5, 16)
        self.enc2 = block(16, 32)
        self.enc3 = block(32, 48)
        self.dec2 = block(80, 32)
        self.dec1 = block(48, 16)
        self.head = nn.Conv2d(16, 4, 1)
        nn.init.zeros_(self.head.weight); nn.init.zeros_(self.head.bias)
        grid = (torch.arange(64).float() + .5) / 64 - .5
        yy, xx = torch.meshgrid(grid, grid, indexing='ij')
        self.register_buffer('grid', torch.stack([xx, yy], dim=-1), persistent=False)
        self.last_logits = None

    def forward(self, image, initial):
        x = F.avg_pool2d(image, 2)
        mean = x.mean((2, 3), keepdim=True)
        std = x.std((2, 3), keepdim=True).clamp_min(.04)
        distances = ((self.grid[None, None] - initial[:, :, None, None]) ** 2).sum(-1)
        prior = -distances / (2 * .08 ** 2)
        a = self.enc1(torch.cat([((x - mean) / std).clamp(-4, 4), prior.exp()], 1))
        b = self.enc2(F.avg_pool2d(a, 2))
        c = self.enc3(F.avg_pool2d(b, 2))
        d = self.dec2(torch.cat([F.interpolate(c, size=b.shape[-2:], mode='bilinear', align_corners=False), b], 1))
        e = self.dec1(torch.cat([F.interpolate(d, size=a.shape[-2:], mode='bilinear', align_corners=False), a], 1))
        logits = self.head(e) + prior
        self.last_logits = logits
        probability = logits.flatten(2).softmax(-1).reshape_as(logits)
        position = (probability[..., None] * self.grid).sum((2, 3))
        return position - initial

    def heatmap_loss(self, target):
        squared = ((self.grid[None, None] - target[:, :, None, None]) ** 2).sum(-1)
        truth = (-squared / (2 * (1.25 / 64) ** 2)).flatten(2).softmax(-1)
        return -(truth * self.last_logits.flatten(2).log_softmax(-1)).sum(-1).mean()
