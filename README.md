# twgeo-demo｜謙哥的實戰基地・台灣空間資料互動展示站

Astro 5 + MapLibre GL JS 的 100% 靜態 3D 互動地圖：雙北 1,512 村里服務缺口、pgRouting 真實步行等時圈 vs 500 m 圓、信義區 OSM 3D 建物。零伺服器、零商業地圖 API。

```bash
npm ci && npm run build                 # 根目錄
ASTRO_BASE=/twgeo-demo/ npm run build   # GitHub Pages 子路徑
```

資料授權：村里／門牌／設施 OGDL-TW-1.0；道路網、等時圈、路徑、建物 © OpenStreetMap contributors（ODbL 1.0，衍生資料同以 ODbL 提供）；底圖 內政部國土測繪中心 NLSC WMTS。
