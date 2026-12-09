# Aircraft model registry

Drop `.glb` files in this folder and list them in `manifest.json`. No code changes needed.
Any aircraft without an entry (or whose file fails to load) keeps its built-in procedural model.

```json
{
  "models": {
    "skyhawk":  { "url": "/models/cessna172.glb", "yawDeg": 0,   "span": 11,   "credit": "Author, CC-BY 4.0, via Sketchfab" },
    "falcon":   { "url": "/models/f16.glb",       "yawDeg": 180, "span": 15 },
    "airliner": { "url": "/models/a320.glb",      "yawDeg": 0,   "span": 34 }
  }
}
```

Keys: `skyhawk`, `baron`, `falcon`, `airliner`.

- `yawDeg`: rotate so the nose points forward (the game flies along -Z). Try 0, 90, 180 or 270.
- `span`: the model's largest dimension in metres in-game (default 12.2).
- `credit`: shown on the loading screen; keep the licence/attribution for CC-BY models.

Good free sources (check the licence on each model):
Sketchfab (filter Downloadable + CC0/CC-BY), Poly Pizza, Kenney.nl (CC0), Quaternius (CC0),
NASA 3D Resources, Smithsonian 3D.

Optimise before shipping: `npx @gltf-transform/cli optimize in.glb out.glb --compress draco --texture-compress webp`
