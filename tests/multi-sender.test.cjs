const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
global.crypto=require('node:crypto').webcrypto;
const OptiCodec=require('../file-codec.js'),OptiFragments=require('../fragment-codec.js');
function node(){return {hidden:false,value:'',textContent:'',children:[],events:{},dataset:{},attributes:{},style:{setProperty(){}},addEventListener(type,fn){this.events[type]=fn;},append(...items){this.children.push(...items);},prepend(...items){this.children.unshift(...items);},replaceChildren(){this.children=[];},setAttribute(k,v){this.attributes[k]=v;},click(){this.events.click?.();},getContext(){return {fillRect(){}};}};}
test('sender displays selected number of distinct frames and advances grid',async()=>{
 const ids=['prepare-file','clear-sender','file-canvas','frame-controls','frame-options','send-file','send-status','frame-speed','qr-density','qr-count','qr-grid','extra-qr','jump-frame','previous-frame','next-frame','toggle-play','go-frame','file-list','empty-workspace','camera-area','stop','status','sender-frame-map','frame-picker-toggle','split-frame','split-area','split-canvas','split-status','split-play','split-prev','split-next','split-close','fragment-status','clear-fragments'];
 const els=Object.fromEntries(ids.map(id=>[id,node()]));els['frame-speed'].value='800';els['qr-density'].value='M';els['qr-count'].value='4';els['camera-area'].hidden=true;
 let tick; const window={addEventListener(){},OptiFragments};
 const context={window,OptiCodec,document:{getElementById:id=>els[id],createElement:node},qrcode:()=>({addData(){},make(){},getModuleCount:()=>1,isDark:()=>false}),Uint8Array,Blob,URL,confirm:()=>true,setInterval:fn=>{tick=fn;return 1;},clearInterval(){},setTimeout};
 vm.runInNewContext(fs.readFileSync('transfer.js','utf8'),context);
 els['send-file'].files=[{size:2400,name:'fixture.bin',arrayBuffer:async()=>new Uint8Array(2400).buffer}];await els['prepare-file'].events.click();
 assert.equal(els['extra-qr'].children.length,3);assert.match(els['send-status'].textContent,/frames 1, 2, 3, 4 of 5/);
 tick();assert.match(els['send-status'].textContent,/frames 5, 1, 2, 3 of 5/);
 els['split-frame'].click();assert.equal(els['qr-grid'].hidden,true);assert.equal(els['split-area'].hidden,false);
 els['split-close'].click();assert.equal(els['qr-grid'].hidden,false);
 els['clear-sender'].click();assert.equal(els['qr-grid'].hidden,true);assert.equal(els['extra-qr'].children.length,0);
});
