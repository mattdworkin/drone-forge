"use strict";
/* DroneForge verified parts database — every entry is a real product,
   with specs and prices checked against the maker's page or a real
   store in Dec 2026 (see `verified`). Motor thrust figures come from
   the makers' published bench tables at the cited prop (propRef).
   No invented components: if it isn't in here, catalog mode won't
   pretend it exists. Mount data (stackMm / motorMountMm / mountMm)
   drives the fit gates in the catalog search — an empty array means
   "not stated by the maker", which the search treats as no gate. */
window.PARTS_DB = {
  verified: "Dec 2026",
  frames: [
    { name:"GEPRC GEP-CX3 Pro Cygnet 3″ frame kit", maker:"GEPRC", price:32.90, url:"https://www.unmannedtechshop.co.uk/products/geprc-cygnet-3-pro-frame-3-inch", wb:145, propIn:3.0, massG:40, stackMm:[20], motorMountMm:[] },
    { name:"GEPRC GEP-CL35 V3 frame", maker:"GEPRC", price:69.99, url:"https://geprc.com/product/gep-cl35-v3-frame/", wb:142, propIn:3.5, massG:126.8, stackMm:[25.5], motorMountMm:[12] },
    { name:"Flywoo Explorer LR 4 V2 frame kit", maker:"Flywoo", price:45.99, url:"https://www.defiancerc.com/collections/new-arrivals/products/flywoo-explorer-lr-4-frame-kit-v2-1", wb:168, propIn:4.0, massG:52, stackMm:[16, 20], motorMountMm:[9, 12] },
    { name:"TBS Source One V5 5″ frame kit", maker:"Team BlackSheep (TBS)", price:38.99, url:"https://www.getfpv.com/tbs-source-one-v5-5-frame-kit.html", wb:226, propIn:5.0, massG:123.5, stackMm:[20, 30.5], motorMountMm:[] },
    { name:"ImpulseRC Apex EVO 5″ frame kit — Mr Steele Edition", maker:"ImpulseRC / GetFPV", price:142.99, url:"https://www.getfpv.com/impulsesrc-apex-evo-frame-kit-mr-steele-edition.html", wb:225, propIn:5.1, massG:118, stackMm:[30.5], motorMountMm:[] },
    { name:"GEPRC GEP-MK5 frame", maker:"GEPRC", price:73.99, url:"https://geprc.com/product/geprc-gep-mk5-frame/", wb:225, propIn:5.0, massG:130, stackMm:[30.5], motorMountMm:[16, 19] },
    { name:"iFlight Chimera7 Pro V2 frame kit", maker:"iFlight / NewBeeDrone", price:119.99, url:"https://newbeedrone.com/a/p/products/iflight-chimera7-pro-v2-fpv-lr-frame-kit", wb:327, propIn:7.5, massG:271, stackMm:[30.5], motorMountMm:[] },
    { name:"HGLRC Rekon7 PRO V2 7-inch frame", maker:"HGLRC", price:84.99, url:"https://rekonfpv.com/collections/7-inch-frame-kit/products/hglrc-rekon7-pro-v2-7-inch-long-range-frame-compatible-with-o4", wb:324, propIn:7.0, massG:383, stackMm:[20, 30.5], motorMountMm:[19] },
  ],
  motors: [
    { name:"T-Motor F1507 3800KV", maker:"T-Motor", price:19.90, url:"https://www.ligpower.com/product/f1507-kv3800-fpv-motor.html?from=rss", kv:3800, propRef:3.1, thrustKgf:0.674, thrustNote:"T3140 3.1×4.0×3 @ 4S, maker's thrust table", massG:15, maxCells:4, peakA:25.87, mountMm:12 },
    { name:"T-Motor F2004 3000KV", maker:"T-Motor / GetFPV", price:26.99, url:"https://www.getfpv.com/distribution/tiger-motors/motors/t-motor-f2004-1700kv-3000kv-motor.html", kv:3000, propRef:5.1, thrustKgf:0.951, massG:16.4, maxCells:5, peakA:30.1, mountMm:12 },
    { name:"GEPRC GR2004 1750KV", maker:"GEPRC", price:19.99, url:"https://geprc.com/product/geprc-gr2004-motors/", kv:1750, propRef:5.0, thrustKgf:1.044, thrustNote:"HQ T5×3 @ 6S, maker's thrust table", massG:16.8, maxCells:6, peakA:18.42, mountMm:12 },
    { name:"EMAX ECO II 2004 2400KV", maker:"EMAX", price:13.40, url:"https://shop.emax-usa.com/collections/20xx/products/eco-ii-2004-brushless-motor-choose-kv", kv:2400, propRef:4.0, thrustKgf:0.930, thrustNote:"Gemfan 4023 @ 6S, maker's thrust table", massG:16.4, maxCells:6, peakA:18.8, mountMm:12 },
    { name:"T-Motor F2203.5 2850KV", maker:"T-Motor", price:19.90, url:"https://www.ligpower.com/product/f2203_5-kv2850-fpv-motor.html", kv:2850, propRef:4.0, thrustKgf:1.069, thrustNote:"Gemfan 4023 @ 6S, maker's thrust table", massG:19.7, maxCells:6, peakA:27.96, mountMm:12 },
    { name:"EMAX ECO II 2207 1900KV", maker:"EMAX", price:12.99, url:"https://shop.emax-usa.com/collections/mini-quad-motors/products/eco-ii-2207-brushless-motor-1700kv-1900kv-2400kv", kv:1900, propRef:5.0, thrustKgf:2.020, thrustNote:"DALPROP Cyclone 5046 @ 6S, maker's thrust table", massG:33.6, maxCells:6, peakA:40.6, mountMm:16 },
    { name:"T-Motor F60 Pro V 2207.5 1950KV", maker:"T-Motor (official store)", price:26.90, url:"https://www.getfpv.com/t-motor-f60-pro-v-2207-5-motor.html", kv:1950, propRef:5.1, thrustKgf:1.99, massG:35, maxCells:6, peakA:42, mountMm:16 },
    { name:"iFlight XING2 2207 1855KV", maker:"iFlight", price:20.99, url:"https://shop.iflight.com/runcam-manu12/xing2-2207-4s-6s-fpv-motor-unibell-pro1464?sort=pd.name&order=DESC&limit=48", kv:1855, propRef:5.1, thrustKgf:1.685, thrustNote:"GF51466 @ 6S, maker's thrust table", massG:31.6, maxCells:6, peakA:35.08, mountMm:16 },
    { name:"BrotherHobby Avenger 2207.5 V3 1900KV", maker:"BrotherHobby", price:32.90, url:"https://rcdrone.top/products/brotherhobby-avenger-2207-5-v3-motor?variant=44596927955168", kv:1900, propRef:5.1, thrustKgf:2.042, thrustNote:"HQ 5.1×4.1×3 @ 6S, maker's thrust table", massG:33.6, maxCells:6, peakA:48.9, mountMm:16 },
    { name:"EMAX ECO II 2807 1300KV", maker:"EMAX", price:26.16, url:"https://shop.emaxmodel.com/collections/28xx/products/emax-eco-ii-series-2807-1300kv-1700kv-1500kv-brushless-motor-for-rc-drone-fpv-racing", kv:1300, propRef:7.0, thrustKgf:2.640, thrustNote:"HQ 7×4×3 @ 6S, maker's thrust table", massG:47.6, maxCells:6, peakA:51.2, mountMm:19 },
    { name:"BrotherHobby Avenger 2806.5 1300KV", maker:"BrotherHobby", price:36.99, url:"https://rcdrone.top/products/brotherhobby-avenger-2806-5-motor?variant=44597147435232&utm_medium=cpc&utm_source=facebook&utm_campaign=Facebook%20Shopping&country=US", kv:1300, propRef:7.0, thrustKgf:2.520, thrustNote:"HQ 7.0×3.5×3 @ 6S, maker's thrust table", massG:41, maxCells:6, peakA:44.4, mountMm:19 },
    { name:"T-Motor F90 2806.5 1300KV", maker:"T-Motor (official store)", price:26.90, url:"https://www.ligpower.com/product/f90-fpv-motor.html", kv:1300, propRef:7.0, thrustKgf:2.361, massG:46.6, maxCells:6, peakA:45.1, mountMm:19 },
    { name:"T-Motor MN3508 KV380", maker:"T-Motor", price:69.90, url:"https://store.tmotor.com/goods.php?id=354", kv:380, propRef:15.0, thrustKgf:1.880, thrustNote:"T-Motor 15×5CF @ 6S, maker's thrust table", massG:103, maxCells:6, peakA:13.3, mountMm:25 },
  ],
  props: [
    { name:"EMAX AVAN Mini 3x2.4x3 propellers (12-pack)", maker:"EMAX", price:14.99, url:"https://alexnld.com/product/6-pairs-emax-avan-mini-3-inch-3x2-4x3-3-blade-rc-drone-fpv-racing-propeller-cw-ccw/", dIn:3.0, pitchRatio:0.8, setsPerUnit:3 },
    { name:"HQProp T3.5x3.5x3 propellers (set of 4)", maker:"HQProp", price:2.80, url:"https://quadmula.com/products/hqprop-t3-5x3-5x3-grey", dIn:3.5, pitchRatio:1.0, setsPerUnit:1 },
    { name:"Gemfan Hurricane 4024 2-blade propellers (8-pack)", maker:"Gemfan", price:3.99, url:"https://newbeedrone.com/products/gemfan-4024-hurricane-durable-2-blade-1-5mm", dIn:4.0, pitchRatio:0.6, setsPerUnit:2 },
    { name:"HQProp BMS 5.1x4.3x3 racing propellers (set of 4)", maker:"HQProp", price:3.99, url:"https://pyrodrone.com/products/hqprop-bms-5-1x4-3x3-propeller-set-of-4", dIn:5.1, pitchRatio:0.843, setsPerUnit:1 },
    { name:"Gemfan Hurricane 51466 V2 MCK 3-blade propellers (set of 4)", maker:"Gemfan", price:4.49, url:"https://www.getfpv.com/gemfan-hurricane-51466-v2-3-blade-propeller-mck-edition-set-of-4.html", dIn:5.1, pitchRatio:0.914, setsPerUnit:1 },
    { name:"HQProp DP 6x3x3 propellers (set of 4)", maker:"HQProp", price:5.49, url:"https://www.getfpv.com/hqprop-dp6x3x3-polycarbonate-3-blade-propeller-set-of-4.html", dIn:6.0, pitchRatio:0.5, setsPerUnit:1 },
    { name:"HQProp DP 7x3.5x3 propellers (set of 4)", maker:"HQProp / Lumenier", price:5.49, url:"https://www.lumenier.com/products/hqprop-dp-7x3-5x3-pc-propeller-set-of-4-smoke-grey", dIn:7.0, pitchRatio:0.5, setsPerUnit:1 },
    { name:"Gemfan LR7035 7x3.5x2 bi-blade propellers", maker:"Gemfan", price:4.99, url:"https://pyrodrone.com/collections/7-inch/products/gemfan-lr7035-7x3-5x2-bi-blade-7-propeller-choose-your-color", dIn:7.0, pitchRatio:0.5, setsPerUnit:1 },
    { name:"Gemfan CL Cinelifter 8040 3-blade propellers (set of 2)", maker:"Gemfan", price:11.99, url:"https://www.getfpv.com/gemfan-cl-cinelifter-8040-3-blade-propeller-set-of-2-reinforced-polycarbonate.html", dIn:8.0, pitchRatio:0.5, setsPerUnit:0.5 },
    { name:"HQ MacroQuad Cinelifter 10x5.5x3 propellers (set of 4)", maker:"HQProp", price:23.98, url:"https://pyrodrone.com/collections/cinelifter-propellers/products/hq-macroquad-cinelifter-prop-10x5-5x3-glass-fiber-reinforced-nylon-1cw-1ccw-black", dIn:10.0, pitchRatio:0.55, setsPerUnit:1 },
  ],
  batteries: [
    { name:"Tattu R-Line 850mAh 4S 95C LiPo", maker:"Gens Ace / Tattu — Tower Hobbies", price:18.99, url:"https://www.towerhobbies.com/product/tattu-r-line-14.8v-850mah-4s-95c-lipo-battery-xt30/TAA8504S95XT3.html", cells:4, mah:850, wh:12.6, massG:104, cRate:95 },
    { name:"GAONENG GNB 850mAh 4S 80C LiPo XT30", maker:"Gaoneng (GNB)", price:31.80, url:"https://www.gaoneng.shop/products/gaoneng-gnb-4s-14-8v-850mah-80c-xt30-lipo-battery", cells:4, mah:850, wh:12.58, massG:106, cRate:80 },
    { name:"Tattu R-Line V5 1300mAh 4S 150C LiPo", maker:"Gens Ace / Tattu (official store)", price:29.99, url:"https://genstattu.com/tattu-r-line-version-5-0-1300mah-4s-14-8v-150c-14-8v-lipo-battery-pack-with-xt60.html", cells:4, mah:1300, wh:19.2, massG:150, cRate:150 },
    { name:"CNHL MiniStar 1300mAh 5S 120C LiPo XT60", maker:"CNHL", price:25.99, url:"https://chinahobbyline.com/products/cnhl-ministar-series-1300mah-18-5v-5s-120c-lipo-battery-with-xt60-plug", cells:5, mah:1300, wh:24.05, massG:205, cRate:120 },
    { name:"CNHL Black Series V2 1100mAh 6S 130C LiPo XT60", maker:"CNHL", price:32.99, url:"https://pyrodrone.com/products/cnhl-black-series-v2-1100mah-22-2v-6s-130c-lipo-battery-xt60", cells:6, mah:1100, wh:24.42, massG:211, cRate:130 },
    { name:"Tattu R-Line V5 1480mAh 6S 150C LiPo", maker:"Gens Ace / Tattu (official store)", price:36.99, url:"https://genstattu.com/tattu-r-line-version-5-0-1480mah-6s-150c-22-2v-lipo-battery-pack-with-xt60.html", cells:6, mah:1480, wh:32.9, massG:237, cRate:150 },
    { name:"Tattu R-Line 2200mAh 6S 95C LiPo", maker:"Gens Ace / Tattu", price:51.99, url:"https://genstattu.com/tattu-2200mah-6s-95c-22-2v-r-line-lipo-battery-with-xt60-plug-for-7-quad/", cells:6, mah:2200, wh:48.8, massG:321, cRate:95 },
    { name:"Lumenier NAV 3000mAh 6S Li-ion (10C)", maker:"Lumenier", price:94.49, url:"https://www.lumenier.com/products/lumenier-nav-3000mah-6s-lithium-ion-battery-xt60", cells:6, mah:3000, wh:66.6, massG:310, cRate:10 },
    { name:"Auline 3000mAh 6S Li-ion (10C)", maker:"Auline", price:92.99, url:"https://wrekd.com/products/auline-22-2v-6s-3000mah-10c-li-ion-battery-xt60", cells:6, mah:3000, wh:66.6, massG:297, cRate:10 },
  ],
  stacks: [
    { name:"SpeedyBee F405 Mini BLS 35A 20x20 stack", maker:"SpeedyBee", price:64.99, url:"https://www.speedybee.com/speedybee-f405-mini-bls-35a-20x20-stack/", maxCells:6, escA:35, mountMm:20 },
    { name:"GEPRC GEP-F722-35A AIO (35A)", maker:"GEPRC", price:104.99, url:"https://www.mepsking.shop/gep-f722-35a-aio.html", maxCells:6, escA:35, mountMm:25.5 },
    { name:"SpeedyBee F405 V4 BLS 55A stack (3–6S)", maker:"SpeedyBee (official store)", price:65.99, url:"https://www.speedybee.com/speedybee-f405-v4-bls-55a-30x30-fc-esc-stack/", maxCells:6, escA:55, mountMm:30.5 },
    { name:"GEPRC TAKER F405 BLS 50A stack", maker:"GEPRC", price:66.99, url:"https://geprc.com/product/geprc-taker-f405-bls-50a-stack/", maxCells:6, escA:50, mountMm:30.5 },
    { name:"Diatone Mamba MK4 F722APP stack with F55 55A ESC", maker:"Diatone", price:97.48, url:"https://www.diatone.us/collections/mamba-stack/products/mb-mk4-f722-app-fc", maxCells:6, escA:55, mountMm:30.5 },
    { name:"Diatone Mamba MK4 F722 stack with F65 65A ESC", maker:"Diatone", price:109.48, url:"https://www.diatone.us/collections/mamba-stack/products/mb-mk4-f722-app-fc", maxCells:6, escA:65, mountMm:30.5 },
  ],
};
