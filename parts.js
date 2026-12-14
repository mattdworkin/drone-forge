"use strict";
// USD per listed retail unit. Stock applies to the indicated variant at the
// linked shop only. Null dimensions mean unpublished, never a promised fit.
(function () {
// Freeze this batch date. Override it per row on later rechecks.
const checked = "2026-12-14";
function part(name, maker, price, in_stock, source_url, specs = {}, verified_date = checked) {
  return { name, maker, price, in_stock, source_url, verified_date, ...specs };
}
const pyro = slug => "https://pyrodrone.com/products/" + slug;
const frame = (wb, propIn, massG, stackMm, motorMountMm, cameraBayMm, vtxMountMm,
               maxStackHeightMm = null, maxVtxHeightMm = null, maxStackWidthMm = null) =>
  ({ wb, propIn, massG, stackMm, motorMountMm, cameraBayMm, vtxMountMm,
     maxStackHeightMm, maxVtxHeightMm, maxStackWidthMm, batteryBayMm:null });
const prop = (dIn, pitchIn, blades, boreMm, benchCode, diameterMm = dIn * 25.4) =>
  ({ dIn, diameterMm, pitchIn, blades, boreMm, benchCode, pitchRatio:pitchIn/dIn, setsPerUnit:1 });
const pack = (cells, mah, cRate, massG, sizeMm, connector = "XT60", chemistry = "lipo") =>
  ({ cells, mah, cRate, massG, sizeMm, footprintMm:sizeMm.slice(0,2), connector, chemistry,
     wh:Math.round(cells * 3.7 * mah) / 1000 });
// uarts counts general-purpose ports when dedicated functions are listed.
// Minimum cross-frame span across both boards with the narrow side across the bay.
const stack = (minCells, maxCells, escA, mountMm, uarts, minWidthMm, heightMm = null) =>
  ({ minCells, maxCells, escA, mountMm, uarts, minWidthMm, heightMm, connector:"solder pads" });

// Each row is [throttle %, measured volts, current A, static thrust g].
// Retain the prop/voltage grouping. Throttle samples are not diameters.
const report = file => "https://shop.iflight.com/image/catalog/TEST%20REPORT/" + file + ".png";
const speedx = "https://geprc.com/wp-content/uploads/2022/10/GEPRC-SPEEDX2-1804-2450KV3450KV-Motor-14-1-1320x2501.jpg";
const f60 = "https://www.ligpower.com/product/f60prov-fpv-motor.html";
function table(source_url, cells, dIn, prop, rows) {
  const points = rows.map(([throttle, volts, currentA, thrustG]) => ({ throttle, volts, currentA, thrustG }));
  const full = points.find(p => p.throttle === 100);
  return { source_url, cells, dIn, prop, points, thrustKgf:full.thrustG/1000, peakA:full.currentA };
}
function motor(kv, massG, maxCells, mountMm, shaftMm, bench) {
  // Reference values for fixed-build comparisons. Search uses the selected table.
  const ref = bench[0];
  return { kv, massG, maxCells, mountMm, shaftMm, bench, bench_source:ref?.source_url ?? null,
    peakA:ref?.peakA, propRef:ref?.dIn, thrustKgf:ref?.thrustKgf };
}

const parts = {
  frames: [
    part("GEPRC GEP-CL35 V3 frame", "GEPRC", 69.99, true, "https://geprc.com/product/gep-cl35-v3-frame/",
      { ...frame(142,3.5,126.8,[25.5],[12],[20],[20,25.5]), ducted:true, ductMm:95 }),
    part("Flywoo Explorer LR 4 V2 frame kit", "Flywoo", 45.99, true, "https://www.defiancerc.com/collections/new-arrivals/products/flywoo-explorer-lr-4-frame-kit-v2-1",
      frame(168,4,52,[16,20],[9,12],[20],[16,20,25.5],19.5,19.5,32.5)),
    part("HGLRC Rekon 5 Lite frame", "HGLRC", 33.99, true, "https://rekonfpv.com/collections/new-arrivals/products/hglrc-rekon-5-lite-frame",
      { ...frame(206,5,52,[25.5],[12],[19,20],[20,25.5],26), suppliedConnector:"XT30" }),
    part("TBS Source One V5 5″ frame kit", "TBS", 38.99, false, "https://www.getfpv.com/tbs-source-one-v5-5-frame-kit.html",
      frame(226,5,123.5,[20,30.5],[],null,null)),
    part("ImpulseRC Apex EVO 5″ Mr Steele frame kit", "ImpulseRC", 142.99, false, "https://www.getfpv.com/impulserc-apex-evo-5-fpv-frame-kit-mr-steele-version.html",
      frame(225,5.1,118,[30.5],[],null,null)),
    part("GEPRC GEP-MK5 Pro frame (black)", "GEPRC", 73.99, true, "https://geprc.com/product/geprc-gep-mk5-frame/",
      frame(225,5,130,[30.5],[16,19],[19,20],[20,30.5])),
    part("iFlight Nazgul ECO XL5 V1.1 frame kit", "iFlight", 66.99, true, "https://shop.iflight.com/Nazgul-XL5-ECO-Frame-Kit-Pro2197",
      frame(245,5.1,233,[20,30.5],[16],null,[20,25,30.5],22,29)),
    part("iFlight AOS 5R V5.1 race frame kit", "iFlight", 49.99, true, "https://shop.iflight.com/AOS-5R-Race-Frame-Kit-Pro2128",
      { ...frame(201,5.3,133,[20],[16],[14],[20,25.5],25,25), cameraNote:"Confirm 14 mm camera print and antenna holder." }),
    part("iFlight AOS 5 V5 frame kit", "iFlight", 113.99, false, pyro("aos-5-v2-5-fpv-drone-frame-kit-1"),
      frame(228,5.2,150,[20,30.5],[16,19],null,[20,25.5,30.5],20,20)),
    part("SpeedyBee Master 5 V2 frame", "SpeedyBee", 89.99, false, pyro("speedybee-master-5-v2-5-fpv-freestyle-frame"),
      frame(226,5.1,140,[30.5],[16],null,[20,25.5,30.5],23)),
    part("SpeedyBee Mario 5 XH O4 Pro frame", "SpeedyBee", 71.99, false, pyro("speedybee-mario-5-xh-o4-pro-version-5-fpv-freestyle-frame"),
      frame(226,5.1,126,[30.5],[16,19],[19,20],[20,25.5])),
    part("HGLRC Rekon7 PRO V2 frame", "HGLRC", 84.99, true, "https://rekonfpv.com/collections/7-inch-frame-kit/products/hglrc-rekon7-pro-v2-7-inch-long-range-frame-compatible-with-o4",
      frame(324,7,383,[20,30.5],[19],[19,20],[20,25.5,30.5])),
    part("iFlight Chimera7 Pro V2 O4 frame kit", "iFlight", 109.99, true, "https://shop.iflight.com/quad-parts-cat20/drone-frame-cat346/Chimera7-O4-Frame-Kit-Pro2286",
      frame(327,7.5,355,[30.5],[16,19],[20],[20,25,30.5],21,30)),
  ],
  motors: [
    // iFlight identifies the second prop only as 5140. J40 is a size proxy.
    part("iFlight XING2 2207 1855KV", "iFlight", 20.99, true, "https://shop.iflight.com/xing2-2207-4s-6s-fpv-motor-unibell-pro1464",
      motor(1855,31.6,6,16,5,[
        table(report("XING2-2207-1855KV"),6,5.1,"GF51466",[
          [50,24,8.23,864],[60,24,11.86,1021],[70,24,17.63,1208],
          [80,24,22.48,1339],[90,24,27.38,1509],[100,24,35.08,1685]]),
        table(report("XING2-2207-1855KV"),6,5.1,"5140",[
          [50,24,7.53,713],[60,24,10.56,909],[70,24,15.36,1081],
          [80,24,20.30,1231],[90,24,26.13,1334],[100,24,35.53,1436]]),
      ])),
    part("iFlight XING 2005 1900KV", "iFlight", 20.99, true, "https://shop.iflight.com/xing-2005-4-6s-fpv-motor-unibell-pro1381",
      motor(1900,21,6,12,1.5,[
        table(report("XING-2005-1900KV"),6,5,"5x3x3",[
          [50,24,4.72,367],[60,24,6.85,515],[70,24,10.27,667],
          [80,24,13.92,798],[90,24,17.25,912],[100,24,19.37,1030]]),
      ])),
    part("iFlight XING2 2809 1250KV", "iFlight", 37.99, true, "https://shop.iflight.com/motors-cat88/XING2-2809-FPV-Motor-Unibell-Pro1673",
      motor(1250,60.7,6,19,5,[
        table(report("XING2-2809-1250KV"),6,7,"GF7040",[
          [50,23.94,5,579],[60,23.89,7.77,794],[70,23.84,11.78,1094],
          [80,23.76,17.10,1432],[90,23.67,23.22,1722],[100,23.56,30.36,2092]]),
        table(report("XING2-2809-1250KV"),6,8,"HQ8x4x3",[
          [50,23.88,9.26,994],[60,23.78,15.62,1409],[70,23.71,21.45,1726],
          [80,23.58,29.85,2158],[90,23.44,39.27,2564],[100,23.30,49.23,2933]]),
      ])),
    part("GEPRC SPEEDX2 1804 2450KV black", "GEPRC", 16.99, true, "https://geprc.com/product/geprc-speedx2-1804-2450kv-3450kv-motor/",
      motor(2450,13.2,6,12,1.5,[
        table(speedx,6,3.5,"GF D90*3",[[50,24,6.9,273],[100,24,17.5,716]]),
        table(speedx,4,3.5,"GF D90*3",[[50,16,3.4,183],[100,16,13.2,467]]),
        table(speedx,6,4,"GF4023",[[50,24,4.1,266],[100,24,18.8,799]]),
        table(speedx,4,4,"GF4023",[[50,16,2.7,158],[100,16,11.7,481]]),
      ])),
    part("GEPRC SPEEDX2 1804 3450KV black", "GEPRC", 16.99, true, "https://geprc.com/product/geprc-speedx2-1804-2450kv-3450kv-motor/",
      motor(3450,13.2,4,12,1.5,[
        table(speedx,4,3.5,"GF D90*3",[[50,16,9.6,258],[100,16,24,675]]),
        table(speedx,3,3.5,"GF D90*3",[[50,12,4.8,196],[100,12,17.6,499]]),
      ])),
    // Selected samples from the T-Motor tables. shaftMm is the prop interface, not the internal shaft.
    part("T-Motor F2203.5 2850KV", "T-Motor", 23.99, false, pyro("t-motor-f2203-5-2850kv-motors"),
      motor(2850,19.7,6,12,1.5,[
        table("https://www.ligpower.com/product/f2203_5-kv2850-fpv-motor.html",6,4,"GF4023",[
          [50,23.85,6.48,397.95],[60,23.78,9.19,499.22],[70,23.70,12.15,626.7],
          [80,23.60,16.53,782.88],[90,23.50,20.76,881.61],[100,23.39,27.96,1068.77]]),
      ])),
    part("T-Motor F60 Pro V 2207.5 1750KV", "T-Motor", 32.99, false, pyro("t-motor-f60-pro-v-1750kv-fpv-drone-motor-grey"),
      motor(1750,34.3,6,16,5,[
        table(f60,6,5.1,"GF51466",[[20,25.2,2.1,222.9],[40,25.2,6.8,565],
          [60,25.1,13.2,877.6],[80,25,22.1,1340],[100,24.8,37.7,1829.2]]),
        table(f60,6,5.1,"T5147-3",[[20,25.2,2.1,227],[40,25.2,6.6,558.6],
          [60,25.1,13.7,910.7],[80,25,24.3,1403.4],[100,24.8,40.5,1882.5]]),
      ])),
    part("T-Motor F60 Pro V 2207.5 1950KV", "T-Motor", 32.99, false, pyro("t-motor-f60-pro-v-1950kv-fpv-drone-motor-grey"),
      motor(1950,33.9,6,16,5,[
        table(f60,6,5.1,"T5147-3",[[20,25.2,2.6,257.8],[40,25.1,8.6,635.8],
          [60,25.1,17.6,996.7],[80,24.9,30.5,1559.5],[100,24.7,49.3,1990.4]]),
      ])),
    part("T-Motor F90 2806.5 1300KV", "T-Motor", 35.99, false, pyro("t-motor-f90-2806-5-long-range-motor"),
      motor(1300,46.6,6,19,5,[
        table("https://www.ligpower.com/product/f90-fpv-motor.html",6,7,"70403",[[30,24.24,2.14,353.46],[40,24.19,4.55,596.38],
          [50,24.1,8.83,947.57],[60,24.01,14.27,1290.19],[70,23.9,20.64,1585.74],
          [80,23.78,27.73,1865.32],[90,23.63,36.73,2210.20],[100,23.48,45.11,2360.61]]),
      ])),
    // A published maximum is useful for the historical validation build only.
    part("EMAX ECO II 2807 1300KV", "EMAX", 16.99, false, "https://newbeedrone.com/products/emax-eco-ii-2807-brushless-motor-1300kv",
      { ...motor(1300,47.6,6,19,5,[]), peakA:51.2, propRef:7, thrustKgf:2.64, benchCells:6,
        reference_url:"https://shop.emax-usa.com/products/eco-ii-2807-brushless-motor-1300kv-1500kv-1700kv" }),
  ],
  props: [
    part("HQProp T3.5x3.5x3 grey", "HQProp", 2.80, true, "https://quadmula.com/products/hqprop-t3-5x3-5x3-grey", prop(3.5,3.5,3,1.5,null)),
    part("Gemfan D90S T-mount 3-blade (Whisky)", "Gemfan", 3.99, true, pyro("gemfan-d90-ducted-durable-3-blade-2cw-2ccw"), prop(3.5,3,3,1.5,"GF D90*3",90)),
    part("Gemfan D90 M5 3-blade", "Gemfan", 3.99, true, pyro("gemfan-d90-ducted-durable-3-blade-t-mount-5mm-2cw-2ccw-choose-color"), prop(3.5,3,3,5,"GF D90*3",90)),
    part("Gemfan Hurricane 4023 T-mount", "Gemfan", 3.99, true, pyro("gemfan-hurricane-4023-3-blade-4-durable-prop-2cw-2ccw-1-5mm-hubchoose-color"), prop(4,2.3,3,1.5,"GF4023",102.2)),
    part("iFlight Nazgul 5030 tri-blade", "iFlight", 3.99, true, pyro("iflight-nazgul-5030-tri-blade-prop"), prop(5,3,3,1.5,"5x3x3")),
    part("HQProp BMS 5.1x4.3x3 racing", "HQProp", 1.60, true, "https://www.myfpvstore.com/drone-propellers/hqprop-bms-racing-prop-5-1x4-3x3-2cw2ccw-pick-your-color/", prop(5.1,4.3,3,5,null)),
    part("HQProp J40 5.1x4x3", "HQProp", 4.49, true, "https://newbeedrone.com/products/hq-juicy-prop-j40-5-1x4x3-2cw-2ccw-poly-carbonate", prop(5.1,4,3,5,"5140")),
    part("Gemfan Hurricane 51466 V2 MCK", "Gemfan", 4.99, true, pyro("gemfan-hurricane-mck-edition-v2-51466-durable-tri-blade-5-prop-2cw-2ccw"), prop(5.1,3.6,3,5,"GF51466",131.8)),
    part("T-Motor T5146 propeller set", "T-Motor", 5.99, true, pyro("t-motor-t5146-propeller-set-of-4"), prop(5.1,4.6,3,5,null)),
    part("Gemfan Flash 7040 tri-blade", "Gemfan", 4.99, true, pyro("gemfan-flash-7040-tri-blade-7-prop-4-pack-choose-color"), prop(7,4,3,5,"GF7040",178.43)),
    part("Gemfan Hurricane 7043-3 Street League", "Gemfan", 4.99, true, pyro("gemfan-hurricane-7-street-league-spec-7043-3-pc-durable-tri-blade-propellers-2cw-2ccw-choose-color"), prop(7,4.3,3,5,null)),
    part("HQProp DP 7x3.5x3 smoke grey", "HQProp", 5.49, true, "https://www.lumenier.com/products/hqprop-dp-7x3-5x3-pc-propeller-set-of-4-smoke-grey", prop(7,3.5,3,5,null)),
    part("Gemfan LR7035 bi-blade", "Gemfan", 4.99, true, "https://pyrodrone.com/collections/7-inch/products/gemfan-lr7035-7x3-5x2-bi-blade-7-propeller-choose-your-color", prop(7,3.5,2,5,null,178.6)),
    part("HQProp 7.5x3.7x3 light grey", "HQProp", 6.99, false, pyro("hq-prop-7-5x3-7x3-durable-tri-blade-light-grey-2cw-2ccw-poly-carbonate"), prop(7.5,3.7,3,5,null)),
  ],
  batteries: [
    part("Tattu R-Line V5 1300mAh 4S 150C", "Tattu", 29.99, true, "https://newbeedrone.com/products/tattu-r-line-version-5-0-1300mah-4s-14-8v-150c-lipo-battery-pack-with-xt60-plug", pack(4,1300,150,156,[75,38,27])),
    part("GNB 1530mAh 4S 160C", "Gaoneng", 33.99, true, pyro("gaoneng-gnb-1530mah-14-8v-4s-160c-lipo-battery-xt60"), pack(4,1530,160,177,[80,38,31])),
    part("CNHL Ultra Black 1550mAh 4S 150C", "CNHL", 38.99, true, pyro("cnhl-ultra-black-series-1550mah-14-8v-4s-150c-lipo-battery-xt60"), pack(4,1550,150,171,[78,39,31])),
    part("DOGCOM 1850mAh 4S 150C", "DOGCOM", 45.99, true, pyro("dogcom-1850mah-4s-14-8v-150c-lipo-battery-xt60"), pack(4,1850,150,199,[78,38,37])),
    part("Tattu R-Line V5 850mAh 6S 150C XT30", "Tattu", 30.99, true, pyro("tattu-r-line-version-5-0-850mah-6s-22-2v-150c-lipo-battery-pack-xt30"), pack(6,850,150,145,[60,30,45],"XT30")),
    part("Tattu R-Line V5 1050mAh 6S 150C", "Tattu", 34.59, true, pyro("tattu-r-line-version-5-0-1050mah-6s-22-2v-150c-lipo-battery-pack-xt60-99"), pack(6,1050,150,186,[76,38,33])),
    part("CNHL Black Series V2 1100mAh 6S 130C", "CNHL", 32.99, true, pyro("cnhl-black-series-v2-1100mah-22-2v-6s-130c-lipo-battery-xt60"), pack(6,1100,130,211,[75,35,39.5])),
    part("Tattu R-Line V5 1200mAh 6S 150C", "Tattu", 32.99, true, pyro("tattu-r-line-version-5-0-1200mah-22-2v-150c-6s1p-lipo-battery-xt60"), pack(6,1200,150,197,[78,40,34])),
    part("Tattu R-Line V5 1480mAh 6S 150C", "Tattu", 36.99, true, "https://newbeedrone.com/products/tattu-r-line-version-5-0-1480mah-6s-150c-fpv-racing-battery-22-2v-lipo-battery-pack-with-xt60-plug", pack(6,1480,150,237,[78,39,44])),
    part("Tattu R-Line V5 1550mAh 6S 150C", "Tattu", 45.29, true, pyro("tattu-r-line-version-5-0-1550mah-6s-150c-22-2v-lipo-battery-xt60"), pack(6,1550,150,254,[78,37,52])),
    part("Tattu R-Line V6 ST 1600mAh 6S 160C", "Tattu", 46.99, true, pyro("tattu-r-line-version-6-0-1600mah-6s-22-2v-160c-st-lipo-battery-pack-xt60"), pack(6,1600,160,240,[77,37.5,40])),
    part("Tattu R-Line V5 1800mAh 6S 150C", "Tattu", 50.99, true, pyro("tattu-r-line-version-5-0-1800mah-6s-22-2v-150c-lipo-battery-pack-xt60"), pack(6,1800,150,287,[77,38,46])),
    part("Tattu R-Line 2200mAh 6S 95C", "Tattu", 40.49, true, "https://genstattu.com/tattu-2200mah-6s-95c-22-2v-r-line-lipo-battery-with-xt60-plug-for-7-quad/", pack(6,2200,95,321,[116,34,38.5])),
    part("Lumenier NAV 3000mAh 6S 10C Li-ion", "Lumenier", 94.49, true, "https://www.lumenier.com/products/lumenier-nav-3000mah-6s-lithium-ion-battery-xt60", pack(6,3000,10,310,[70,55,38],"XT60","liion")),
    part("Tattu G-Tech 3500mAh 6S 150C XT90-S", "Tattu", 96.99, true, pyro("tattu-g-tech-3500mah-6s-150c-lipo-battery-pack-xt90-s"), pack(6,3500,150,580,[139,43,46],"XT90-S")),
  ],
  stacks: [
    // SpeedyBee discontinued both models. Tekkonect still lists Mini inventory.
    part("SpeedyBee F405 Mini BLS 35A 20x20 stack", "SpeedyBee", 89.99, true, "https://www.tekkonect.com/products/speedybee-f405-mini-bls-35a-20x20-stack",
      { ...stack(3,6,35,20,4,32,15.2), specs_url:"https://store-fhxxhuiq8q.mybigcommerce.com/product_images/img_SpeedyBee_F405_Mini_BLS_35A/SpeedyBee-f405-mini-stack-Manual-en.pdf" }),
    part("SpeedyBee F405 V4 BLS 55A stack", "SpeedyBee", 65.99, false, "https://www.speedybee.com/speedybee-f405-v4-bls-55a-30x30-fc-esc-stack/",
      { ...stack(3,6,55,30.5,4,44,18.3), status:"discontinued" }),
    part("GEPRC TAKER F722 35A 32Bit AIO", "GEPRC", 69.99, true, "https://geprc.com/product/geprc-taker-f722-35a-32bit-aio/", stack(2,6,35,25.5,5,33.5)),
    part("GEPRC TAKER F722 45A 32Bit AIO", "GEPRC", 79.99, true, "https://geprc.com/product/geprc-taker-f722-45a-32bit-aio/", stack(2,6,45,25.5,5,33.5)),
    part("iFlight BLITZ Mini F7 + E55", "iFlight", 148.99, true, pyro("iflight-blitz-mini-f7-stack-55a-esc-4-in1-mpu6000-20x20"), stack(2,6,55,20,5,35)),
    part("Skystars F7 Mini HD Pro + KM55A", "Skystars", 126.99, true, pyro("skystars-f7-mini-hdpro-flight-controller-and-ka55-55a-am32-32bit-esc-stack-20x20mm"), stack(3,6,55,20,6,35)),
    part("Aikon F405 + 60A BLHeli-S", "Aikon", 99.99, true, pyro("aikon-f4-3030-f405-flight-controller-and-60a-blheli_s-4-in-1-esc-stack-30x30mm"), stack(3,6,60,30.5,5,null)),
    part("Sequre H743 V2 + E70 G1 AM32", "Sequre", 199.99, true, pyro("sequre-h743-v2-e70-g1-4-8s-stack-h743-v2-icm42688p-flight-controller-and-70a-am32-128k-4in1-esc-20x20mm"), stack(4,8,70,20,6,36.5)),
    part("Sequre H743 V2 + E70 G2 AM32", "Sequre", 184.99, true, pyro("sequre-h743-v2-e70-g2-4-8s-stack-h743-v2-icm42688p-flight-controller-and-70a-am32-128k-4in1-esc-30x30mm"), stack(4,8,70,30.5,6,42.5)),
  ],
  cameras: [
    part("Caddx Ant 4:3 silver nano", "Caddx", 23.99, true, pyro("caddx-ant-4-3-silver-nano-fpv-camera"),
      { system:"analog", widthMm:14, bracketMm:19, connector:"CVBS" }),
    part("Caddx Ratel Pro 1500TVL", "Caddx", 62.99, true, pyro("caddx-ratel-pro-1500tvl-bsi-sensor-pal-ntsc-2-8mm-fpv-camera-black"),
      { system:"analog", widthMm:19, connector:"CVBS" }),
    part("RunCam Phoenix 2 micro silver", "RunCam", 38.99, false, pyro("runcam-phoenix-2-micro-camera-silver"),
      { system:"analog", widthMm:19, connector:"CVBS" }),
    part("RunCam Phoenix 2 SE micro black", "RunCam", 32.99, false, pyro("runcam-phoenix-2-special-edition-micro-analog-fpv-camera-black"),
      { system:"analog", widthMm:19, connector:"CVBS" }),
    // Complete air units include camera, transmitter and antenna(s).
    part("DJI O4 Air Unit", "DJI", 139, false, pyro("dji-o4-air-unit-digital-transmission-system"),
      { system:"O4", widthMm:12.36, vtxMountMm:[20], heightMm:6, connector:"UART", inputV:[3.7,13.2] }),
    part("DJI O4 Air Unit Pro", "DJI", 229, true, "https://www.bhphotovideo.com/c/product/1870780-REG/dji_cp_fp_00000233_01_o4_air_unit_pro.html",
      { system:"O4 Pro", widthMm:20, vtxMountMm:[20,25.5], heightMm:13, connector:"UART", inputV:[7.4,26.4], specs_url:pyro("dji-o4-air-unit-pro-digital-transmission-system") }),
    part("Walksnail Avatar HD Pro Kit dual antenna 32GB", "Walksnail", 215.99, true, pyro("walksnail-avatar-hd-pro-kit-dual-antennas-version-32g-with-pro-camera-gyroflow-for-walksnail-avatar-fatshark-dominator-hd-fpv-system"),
      { system:"Walksnail", widthMm:19, vtxMountMm:[20,25.5], heightMm:10.5, connector:"UART", inputV:[6,25.2] }),
  ],
  vtx: [
    part("TBS Unify Pro32 HV MMCX", "TBS", 65.99, true, pyro("tbs-unify-pro32-hv-mmcx"), { connector:"MMCX", mountMm:null, sizeMm:[37,24,6], inputV:[6,25] }),
    part("TBS Unify Pro 5G8 V3 SMA", "TBS", 49.99, true, pyro("tbs-unify-pro-5g8-v3-sma"), { connector:"SMA", mountMm:null }),
    part("TBS Unify Pro32 Nano 5G8 V1.1", "TBS", 37.99, true, pyro("tbs-unify-pro32-nano-5g8"), { connector:"U.FL", mountMm:null, inputV:[3,13], sizeMm:[15,13,2] }),
    part("Rush Tank Mini SmartAudio", "RushFPV", 48.99, false, pyro("rush-tank-mini-vtx-5-8g-smart-audio-20x20-stackable"), { connector:"MMCX", mountMm:20 }),
    part("PandaRC VT5804M V2", "PandaRC", 28.99, false, pyro("pandarc-vt5804m-v2-30x30-5-8ghz25-600mw-vtx-mmcx"), { connector:"MMCX", mountMm:30.5 }),
  ],
  antennas: [
    part("TrueRC CORE 5.8GHz 85mm RHCP", "TrueRC", 14.99, true, pyro("truerc-core-5-8ghz-ufl-85mm-fpv-antenna-rhcp"), { connector:"U.FL" }),
    part("FlyFishRC Osprey 5.8GHz 140mm RHCP", "FlyFishRC", 9.99, true, pyro("flyfishrc-osprey-5-8ghz-140mm-black-ipex-ufl-antenna-rhcp"), { connector:"U.FL" }),
    part("FlyFishRC Osprey 5.8GHz 90mm RHCP", "FlyFishRC", 8.99, true, pyro("flyfishrc-osprey-5-8ghz-90mm-mmcx-90-degree-antenna-rhcp-90mm"), { connector:"MMCX" }),
    part("Lumenier Micro AXII 2 5.8GHz regular RHCP", "Lumenier", 25.99, true, pyro("lumenier-micro-axii-2-5-8ghz-antenna-regular-mmcx-rhcp"), { connector:"MMCX" }),
    part("SpeedyBee V2 5.8GHz RHCP pair", "SpeedyBee", 20.99, true, pyro("speedybee-v2-5-8ghz-rhcp-antenna-2pcs-mmcx"), { connector:"MMCX" }),
    part("Foxeer Micro Lollipop 5.8GHz RHCP", "Foxeer", 25.99, true, pyro("foxeer-micro-lollipop-fpv-antenna-5-8g-2-5dbi-high-gain-straight-mmcx-rhcp"), { connector:"MMCX" }),
  ],
  gps: [
    part("GEPRC GEP-M10", "GEPRC", 25.99, true, pyro("geprc-gep-m10-gps-module-1"), { connector:"UART", sizeMm:[22,22,8.2] }),
    part("GEPRC GEP-M10-DQ", "GEPRC", 32.99, true, pyro("geprc-gep-m10-dq-gps-module-1"), { connector:"UART", sizeMm:[22,22,8.2] }),
    part("GEPRC GEP-M1025", "GEPRC", 28.99, true, pyro("geprc-gep-m1025-gps-module"), { connector:"UART" }),
    part("TBS M10 GPS GLONASS", "TBS", 20.99, true, pyro("tbs-m10-gps-glonass-module"), { connector:"UART" }),
    part("GEPRC GEP-M10nano", "GEPRC", 24.99, false, pyro("geprc-gep-m10nano-gps-module"), { connector:"UART", sizeMm:[15,15,5.5] }),
  ],
  receivers: [
    part("RadioMaster RP2 V2 ELRS 2.4GHz ceramic", "RadioMaster", 24.99, true, pyro("radiomaster-rp2-elrs-2-4ghz-nano-receiver-w-ceramic-antenna"), { connector:"CRSF UART", sizeMm:[13,11,7] }),
    part("RadioMaster RP1 V2 ELRS 2.4GHz", "RadioMaster", 24.99, false, pyro("radiomaster-rp1-elrs-2-4ghz-nano-receiver-w-ufl-antenna"), { connector:"CRSF UART" }),
    part("RadioMaster RP3 ELRS 2.4GHz diversity", "RadioMaster", 31.99, true, pyro("radiomaster-rp3-elrs-2-4ghz-diversity-nano-receiver-w-ufl-antennas"), { connector:"CRSF UART" }),
    part("Happymodel EP1 TCXO ELRS 2.4GHz", "Happymodel", 23.99, true, pyro("happymodel-2-4g-expresslrs-ep1-tcxo-rx-receiver-module"), { connector:"CRSF UART" }),
    part("Happymodel EP2 TCXO ELRS 2.4GHz", "Happymodel", 23.99, true, pyro("happymodel-2-4g-expresslrs-ep2-tcxo-rx-receiver-module"), { connector:"CRSF UART" }),
  ],
  buzzers: [
    part("VIFLY Finder 2", "VIFLY", 16.99, true, pyro("vifly-finder-2-buzzer-lost-drone-finder-locater-alarm"), { sizeMm:[24,13,16] }),
    part("JHE20B Quad Finder LED buzzer", "JHEMCU", 9.99, true, pyro("jhe20b-quad-finder-led-buzzer-beacon-w-internal-battery"), { sizeMm:[22,12,9.5] }),
    part("VIFLY Beacon wireless buzzer", "VIFLY", 20.99, true, pyro("vifly-beacon-wireless-buzzer-for-any-drone")),
    part("TUNERC Buzzer V3", "TUNERC", 2.99, true, pyro("tunerc-buzzer-v2-with-built-in-driver-circuit")),
    part("GEPRC Super Buzzer", "GEPRC", 12.99, false, pyro("geprc-super-buzzer")),
  ],
  hardware: [
    part("Heavy-duty double-sided tape 20mm", "3M", 5.99, true, pyro("heavy-duty-3m-black-double-sided-tape-choose-width"), { type:"mounting tape" }),
    part("M2 nylon standoff, screw and nut assortment (300 pcs)", "Pyrodrone", 11.99, true, pyro("300pcs-m2-nylon-black-hex-screw-nut-spacer-stand-off-varied-length-assortment-kit-box"), { thread:"M2" }),
    part("M3 nylon standoff, screw and nut assortment (300 pcs)", "Pyrodrone", 14.99, true, pyro("300pcs-m3-nylon-black-hex-screw-nut-spacer-stand-off-varied-length-assortment-kit-box"), { thread:"M3" }),
    part("7075 aluminium M3 stack screws 25mm (5 pcs)", "Pyrodrone", 5.99, true, pyro("7075-aluminum-m3-stack-screws-25mm-1-pc"), { thread:"M3" }),
    part("XT60 male device connectors (8 pcs)", "Pyrodrone", 5.99, true, pyro("black-xt60-8-pack-male-device"), { connector:"XT60" }),
    part("Amass XT90 male connector", "Amass", 1.99, true, pyro("amass-xt90-connector-male"), { connector:"XT90" }),
  ],
  straps: [
    part("Pyrodrone non-slip strap 16×250mm", "Pyrodrone", 1.99, true, pyro("pyro-drone-battery-strap-4-pcs-pack-16mm-x-250mm"), { lengthMm:250, widthMm:16 }),
    part("Gemfan Kevlar strap 20×250mm", "Gemfan", 2.99, true, pyro("gemfan-kevlar-battery-strap-w-woven-rubber-grip-metal-buckle-250x20mm"), { lengthMm:250, widthMm:20 }),
    part("PIRAT strap 20×230mm", "PIRAT", 5.99, true, pyro("pirat-5-fpv-drone-battery-strap-2-pc-230x20mm"), { lengthMm:230, widthMm:20 }),
  ],
  capacitors: [
    part("XT60 pigtail with 35V 1000µF capacitor, 12AWG (3 pcs)", "Pyrodrone", 12.99, true, pyro("black-xt60-lipo-pigtail-w-35v-1000uf-capacitor-12awg-3pcs"), { connector:"XT60", ratedV:35 }),
    part("XT60 pigtail with 35V 680µF capacitor, 16AWG (3 pcs)", "Pyrodrone", 11.99, true, pyro("black-xt60-lipo-pigtail-w-35v-680uf-capacitor-16awg-3pcs"), { connector:"XT60", ratedV:35 }),
    part("NewBeeDrone 1000µF 35V solid-state capacitor", "NewBeeDrone", 6.99, true, "https://newbeedrone.com/products/newbeedrone-1000uf-35v-solid-state-capacitor", { connector:null, ratedV:35 }),
    part("Rubycon UPL 470µF 50V capacitors (10 pcs)", "Rubycon", 6.99, false, pyro("flyfishrc-rubycon-upl-50v-470uf-12-5x22mm-capacitor-10-pcs"), { connector:null, ratedV:50 }),
  ],
  drones: [
    part("Nazgul Evoque F5X V2 6S analog PNP", "iFlight", 399.96, true, "https://zonefpv.com/products/iflight-nazgul-evoque-f5-v2-6s-5inch-freestyle-quadcopter-fpv-drone-mini-f722-55a-1-6w-vtx-xing-e-pro-2207?variant=48231339098360",
      { propIn:5, maxSpeed:190, dryG:419, hoverMin:11.5, hoverMah:1550, specs_url:"https://shop.iflight.com/Nazgul-Evoque-F5-V2-6S-Pro1954" }),
    part("Nazgul Evoque F5D V2 O4 6S HD ELRS", "iFlight", 715.99, true, "https://newbeedrone.com/products/iflight-nazgul-evoque-f5-v2-o4-6s-hd",
      { propIn:5, maxSpeed:190, dryG:436, hoverMin:11.5, hoverMah:1550, specs_url:"https://shop.iflight.com/index.php?product_id=2444&route=product%2Fproduct" }),
  ],
};
if (typeof module !== "undefined" && module.exports) module.exports = parts;
else globalThis.PARTS_DB = parts;
})();
