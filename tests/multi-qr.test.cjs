const {test}=require('node:test'),assert=require('node:assert/strict');
const qr=require('../vendor/qrcode-generator.js'),jsQR=require('../vendor/jsQR.js'),multi=require('../multi-qr.js');
function mosaic(values,columns=2){const side=400,w=side*columns,pixels=new Uint8ClampedArray(w*w*4);pixels.fill(255);values.forEach((v,i)=>{const code=qr(0,'M');code.addData(v,'Byte');code.make();const n=code.getModuleCount(),scale=Math.floor(side/(n+8)),offset=Math.floor((side-(n+8)*scale)/2),ox=(i%columns)*side+offset,oy=Math.floor(i/columns)*side+offset;for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const j=((oy+(y+4)*scale+dy)*w+ox+(x+4)*scale+dx)*4;pixels[j]=pixels[j+1]=pixels[j+2]=0;}});return {width:w,height:w,data:pixels};}
test('decodes four independent synthetic QR codes without changing source',()=>{const image=mosaic(['one','two','three','four']),before=image.data.slice();assert.deepEqual(multi.decode(image,jsQR).map(x=>x.rawValue).sort(),['four','one','three','two']);assert.deepEqual(image.data,before);});
test('decodes one QR and rejects malformed input',()=>{assert.deepEqual(multi.decode(mosaic(['one']),jsQR).map(x=>x.rawValue),['one']);assert.throws(()=>multi.decode({width:1,height:1,data:[]},jsQR),/Invalid/);});

test('decodes a synthetic three by three grid',()=>{const values=Array.from({length:9},(_,i)=>'frame-'+(i+1));assert.deepEqual(multi.decode(mosaic(values,3),jsQR).map(x=>x.rawValue).sort(),values.sort());});

test('four actual file frames in one synthetic image reconstruct the file', async()=>{
 global.crypto=require('node:crypto').webcrypto;
 const codec=require('../file-codec.js'), source=Uint8Array.from({length:1800},(_,i)=>(i*29)%256);
 const frames=await codec.createFrames(source,'test.bin');
 const found=multi.decode(mosaic(frames),jsQR); assert.equal(found.length,4);
 const receiver=codec.createReceiver(); for(const code of found) await receiver.accept(code.rawValue);
 const [file]=receiver.list(); assert.equal(file.state,'Verified'); assert.deepEqual(receiver.download(file.id),source);
});
