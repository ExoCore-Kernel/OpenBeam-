const T=require('three');
// Read just the first S3TC mip. Software decode also works without WEBGL_compressed_texture_s3tc.
export function decodeDDS(b){
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u=x=>v.getUint32(x,true),w=u(16),h=u(12),d5=u(84)===0x35545844;
 if(u(0)===0x20534444&&u(84)===0x32495441)return readBC5(v,w,h);
 if(u(0)!==0x20534444||(!d5&&u(84)!==0x31545844)||w%4||h%4||!w||!h||w>4096||h>4096||b.length<128+w*h*(d5?1:.5))throw Error('Unsupported DDS');
 const data=new Uint8Array(4*w*h),c=new Uint8Array(16).fill(255),a=new Uint8Array(8);let off=128;
 for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4){
  let ab=0;
  if(d5){
   a[0]=b[off];a[1]=b[off+1];let n=a[0]>a[1]?7:5;a[6]=0;a[7]=255;
   for(let i=1;i<n;i++)a[1+i]=(a[0]*(n-i)+a[1]*i)/n;
   ab=u(off+2)+v.getUint16(off+6,true)*4294967296;off+=8;
  }
  const p=v.getUint16(off,true),q=v.getUint16(off+2,true);let mask=u(off+4);off+=8;
  for(let i=0;i<2;i++){let val=i?q:p;c[i*4]=(val>>11)*255/31;c[i*4+1]=((val>>5)&63)*255/63;c[i*4+2]=(val&31)*255/31}
  for(let k=0;k<3;k++){
   c[8+k]=p>q||d5?(2*c[k]+c[k+4])/3:(c[k]+c[k+4])/2;
   c[12+k]=p>q||d5?(c[k]+2*c[k+4])/3:0;
  }
  for(let i=0;i<16;i++){
   let z=4*((y+(i>>2))*w+x+(i&3)),j=4*(mask&3);
   data[z]=c[j];data[z+1]=c[j+1];data[z+2]=c[j+2];data[z+3]=d5?a[ab&7]:255;
   ab=Math.floor(ab/8);mask>>>=2;
  }
 }
 return {data,w,h};
}
export function texture({data,w,h},srgb=true,flip=true){
 const tex=new T.DataTexture(data,w,h);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.flipY=flip;tex.generateMipmaps=true;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.anisotropy=4;
 if(srgb)tex.colorSpace=T.SRGBColorSpace;
 tex.needsUpdate=true;return tex;
}
// ATI2 stores two independent BC4 blocks. Recover the third normal component.
function readBC5(v,w,h){
 if(w%4||h%4||w<4||h<4||w>4096||h>4096||v.byteLength<128+w*h)throw Error('Bad BC5 dimensions');
 const data=new Uint8Array(w*h*4),palette=new Uint8Array(8);
 let off=128;
 for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4){
  for(let ch=0;ch<2;ch++){
   palette[0]=v.getUint8(off);palette[1]=v.getUint8(off+1);
   let n=palette[0]>palette[1]?7:5;palette[6]=0;palette[7]=255;
   for(let k=1;k<n;k++)palette[k+1]=((n-k)*palette[0]+k*palette[1])/n;
   let idx=v.getUint32(off+2,true)+4294967296*v.getUint16(off+6,true);off+=8;
   for(let k=0;k<16;k++){data[4*((y+(k>>2))*w+x+(k&3))+ch]=palette[idx&7];idx=Math.floor(idx/8)}
  }
 }
 return normals({data,w,h});
}
export function normals(map,packed=false){
 const a=map.data;
 for(let i=0;i<a.length;i+=4){
  if(packed)a[i]=a[i+3];
  const dx=a[i]/127.5-1,dy=a[i+1]/127.5-1;
  a[i+2]=127.5*(1+Math.sqrt(Math.max(0,1-dx*dx-dy*dy)));a[i+3]=255
 }
 return map
}
