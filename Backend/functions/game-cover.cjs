'use strict';
const {deny}=require('./request.cjs');
const MAX_ENCODED=12000,WIDTH=192,HEIGHT=176;
const base64=x=>typeof x==='string'&&x.length<=MAX_ENCODED&&x.length>=16&&/^[A-Za-z0-9+/]+={0,2}$/.test(x);
const invalid=()=>deny('Cover must be a valid 192 × 176 JPEG no larger than 9 KB');
function coverJpeg(value){
 if(!base64(value))invalid();
 const bytes=Buffer.from(value,'base64');
 if(bytes.toString('base64')!==value||bytes.length>9000||bytes.length<16||bytes.readUInt16BE(0)!==0xffd8)invalid();
 const clean=[bytes.subarray(0,2)];let i=2,components=0,quant=false,huffman=false;
 while(i+4<=bytes.length){
  const beginning=i;
  if(bytes[i++]!==0xff)invalid();
  while(bytes[i]===0xff)i++;
  const tag=bytes[i++];
  if(i+2>bytes.length)invalid();
  const length=bytes.readUInt16BE(i),end=i+length;
  if(length<2||end>bytes.length)invalid();
  if(tag>=0xe0&&tag<=0xef||tag===0xfe){i=end;continue;} // Strip EXIF, comments and other metadata.
  if(tag===0xc0){
   if(components||length<8||bytes[i+2]!==8||bytes.readUInt16BE(i+3)!==HEIGHT||bytes.readUInt16BE(i+5)!==WIDTH)invalid();
   components=bytes[i+7];
   if(![1,3].includes(components)||length!==8+components*3)invalid();
  }else if(tag===0xdb){if(length<67)invalid();quant=true;}
  else if(tag===0xc4){if(length<19)invalid();huffman=true;}
  else if(tag===0xdd){if(length!==4)invalid();}
  else if(tag===0xda){
   if(!components||!quant||!huffman||length!==6+2*components||bytes[i+2]!==components||bytes[end-3]!==0||bytes[end-2]!==63||bytes[end-1]!==0)invalid();
   // Allow only entropy bytes, byte-stuffing and restart markers up to one
   // EOI at the end. No extra scans, nested content or trailing payload.
   let scan=end;
   while(scan<bytes.length){
    if(bytes[scan++]!==0xff)continue;
    const marker=bytes[scan++];
    if(marker===0||marker>=0xd0&&marker<=0xd7)continue;
    if(marker===0xd9&&scan===bytes.length&&scan>end+2){
     clean.push(bytes.subarray(beginning));
     return Buffer.concat(clean).toString('base64');
    }
    invalid();
   }
   invalid();
  }else invalid();
  clean.push(bytes.subarray(beginning,end));i=end;
 }
 invalid();
}
function thumbnailUrl(jpeg){return base64(jpeg)?'data:image/jpeg;base64,'+jpeg:null;}
module.exports={coverJpeg,thumbnailUrl};
