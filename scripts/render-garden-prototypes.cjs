// Offline visual regression fixture. Original vector artwork, no stock or owner files.
const {sharp,renderPinToPng,renderPinThumbnailFromPng,renderPinMobilePreviewFromPng,EDITORIAL_LAYOUTS}=require('../packages/pin-render/dist/index.js');
const path=require('node:path');
const fs=require('node:fs/promises');
const output=path.join(__dirname,'..','docs','garden-previews');
const headlines=['Fresh herbs in small spaces','How to grow a kitchen garden on your balcony','A windowsill herb garden'];
async function artwork(){
  const leaf=(x,y,scale,angle,color)=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
    <path d="M0 0 Q-100-108 0-212Q104-102 0 0" fill="${color}"/>
    <path d="M0 0Q-2-113 0-212Q100-108 0 0" fill="#0C4335" opacity=".32"/>
    <path d="M0 0V-189 M0-37L-32-85M0-72L-37-125M0-109L-26-152 M0-53L37-97M0-86L35-135M0-120L25-160" fill="none" stroke="#DBE8A3" stroke-width="2.4" opacity=".6"/>
  </g>`;
  let plants='';
  for(const [x,y,scale,angle] of [[430,788,1.1,-40],[510,760,1.04,42],[491,726,1.2,-5],[520,776,0.75,75],[427,758,.66,-71]]){
    plants+='<g transform="translate('+x+' '+y+') rotate('+angle+') scale('+scale+')"><path d="M0 70Q-20-230 0-456" stroke="#406542" stroke-width="12" fill="none"/>';
    plants+=leaf(0,-438,.88,-5,'#69954D');
    for(let i=0;i<4;i++){
      plants+=leaf(-6,-408+95*i,1+i*.1,-50-i*11,['#86A443','#3B733E','#659344','#1F5940'][i]);
      plants+=leaf(-4,-385+95*i,1+i*.11,54+i*9,['#52823D','#98AB48','#578542','#326E40'][i]);
    }
    plants+='</g>';
  }
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1320" viewBox="0 0 1000 1100">
  <defs><linearGradient id="sun" x2=".9" y2="1"><stop stop-color="#F7E6C5"/><stop offset="1" stop-color="#CCB783"/></linearGradient>
  <linearGradient id="pot"><stop stop-color="#AD4834"/><stop offset=".4" stop-color="#E88A56"/><stop offset="1" stop-color="#A64025"/></linearGradient></defs>
  <rect width="1000" height="1100" fill="url(#sun)"/>
  <path d="M0 250L950 0H1000V220L0 540ZM0 602L1000 280V550L0 930Z" fill="#FFF8D5" opacity=".55"/>
  <circle cx="759" cy="229" r="175" fill="#FFF3CA"/>
  <path d="M0 870H1000V1100H0Z" fill="#BD976B"/>
  <ellipse cx="518" cy="1012" rx="382" ry="42" fill="#87532D" opacity=".45"/>
  <path d="M274 751H726L660 1002Q500 1040 340 1002Z" fill="url(#pot)"/>
  <path d="M274 751H726L710 823Q510 883 290 823Z" fill="#713720" opacity=".4"/>
  <ellipse cx="500" cy="734" rx="243" ry="59" fill="#743625" stroke="#E78657" stroke-width="23"/>
  ${plants}
  <path d="M246 737Q480 856 754 737L748 801Q497 889 251 801Z" fill="url(#pot)"/>
  <path d="M254 745Q485 852 744 745" stroke="#FFB483" stroke-width="7" fill="none"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
async function main(){
  await fs.mkdir(output,{recursive:true});
  const imageBuffer=await artwork(),layers=[];
  for(const [index,templateId] of EDITORIAL_LAYOUTS.entries()){
    const start=performance.now();
    const png=await renderPinToPng({templateId,headline:headlines[index],domain:'https://gardencrafted.online/',brandName:'Garden Crafted',imageBuffer});
    await fs.writeFile(path.join(output,templateId+'.png'),png);
    const thumb=await renderPinThumbnailFromPng(png,path.join(output,templateId+'-thumb.png'));
    const mobile=await renderPinMobilePreviewFromPng(png,path.join(output,templateId+'-mobile.png'));
    layers.push({input:await fs.readFile(thumb.filePath),left:20+320*index,top:20});
    console.log(templateId,Math.round(performance.now()-start)+'ms',png.length+' bytes','thumb:'+thumb.fileSize,'mobile:'+mobile.fileSize);
  }
  await sharp({create:{width:980,height:490,channels:3,background:'#D0DCD7'}}).composite(layers).png().toFile(path.join(output,'contact-sheet.png'));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={artwork};
