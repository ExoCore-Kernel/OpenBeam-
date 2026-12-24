# SPDX-License-Identifier: GPL-3.0-only
# RM Monster Supercar by Régis Meyssonnier. OpenBeam adaptation, 2026-12-24.
# Data-only, indexed geometry conversion from the pinned COLLADA source.
from pathlib import Path
import io, zipfile, tempfile, py7zr
from lxml import etree as ET
import numpy as np
base=Path(__file__).resolve().parent
meshes={}
def append(name,pos,nor):
 if not len(pos):return
 meshes.setdefault(name,[]).append(np.column_stack((pos*10000,nor*32000)).round().astype('<i2'))
def quad(key,pts):
 p=np.array(pts)[[0,1,2,0,2,3]]
 normal=np.cross(p[1]-p[0],p[2]-p[0]);normal/=np.linalg.norm(normal)
 append(key,p,np.tile(normal,(6,1)))
def key(n,mat,x):
 side='L' if x else 'R'
 if n=='Vitre':return 'windshield'
 if n.startswith('PhareAmp'):return 'lamp'+side
 if n in ('Plane.011','Plane.012'):return 'tail'+side
 if n=='Plane.009':return 'reflector'
 if 'carrosserie' in mat:k='paint'
 elif 'Chrome' in mat:k='metal'
 elif 'Rouge' in mat or 'SeatCote' in mat:k='leather'
 elif 'Seat' in mat:k='seats'
 elif 'Orange' in mat:k='cabin'
 elif 'NoirMet' in mat:k='carbon'
 elif 'Wood' in mat:k='alloy'
 else:k='trim'
 if n=='Capot':return k+'.bonnet'
 if n in ('AileCoqueToit','Plane.010','Plane.005'):return k+'.boot'
 if n.startswith(('Porte','PBac','INtPorte','IntPorte','PPoign','Ppoign')) or n in ('Plane.003','Plane.002'):
  return k+'.door'+side
 if n in ('Plane.006','Plane.007','Plane.023','CapotExtPChoc','AileronArr'):return 'carbon'
 return k
def xyz(p):
 return np.stack((-p[:,1],p[:,0],p[:,2]),axis=1)
def read(path):
 root=ET.parse(path,ET.XMLParser(huge_tree=True,resolve_entities=False,no_network=True)).getroot()
 for el in root.iter():el.tag=el.tag.split('}')[-1]
 geos={el.attrib['id']:el for el in root.findall('.//geometry')}
 for node in root.findall('.//visual_scene/node'):
  n=node.get('name')
  if n.startswith(('wheel','Butt','Aero','essgl','cligno','Pedale','TBPC2','FerVolant','engineroll','autoroll','PBac','Central','BlocCentralsur')) or n in ['Plane.019','Plane.006']:continue
  inst=node.find('instance_geometry')
  if inst is None:continue
  g=geos[inst.get('url')[1:]]
  tf=np.fromstring(node.find('matrix').text,sep=' ').reshape(4,4)
  def src(id):return np.fromstring(g.find("mesh/source[@id='"+id+"']/float_array").text,sep=' ').reshape(-1,3)
  p=src(g.find('mesh/vertices/input').get('source')[1:])
  p=xyz(p@tf[:3,:3].T+tf[:3,-1])-[0,.95,.15]
  for t in g.findall('mesh/triangles'):
   inputs=t.findall('input')
   ix=np.fromstring(t.find('p').text,sep=' ',dtype=int).reshape(-1,max(int(k.get('offset')) for k in inputs)+1)
   ip,ino=[next(k for k in inputs if k.get('semantic')==sem) for sem in ('VERTEX','NORMAL')]
   pos=p[ix[:,int(ip.get('offset'))]]
   nor=xyz(src(ino.get('source')[1:])[ix[:,int(ino.get('offset'))]]@np.linalg.inv(tf[:3,:3]))
   nor/=np.maximum(1e-9,np.linalg.norm(nor,axis=1,keepdims=True))
   mask=(pos[:,0].reshape(-1,3).mean(axis=1)>0).repeat(3)
   for side in [True,False]:
    take=mask==side;append(key(n,t.get('material'),side),pos[take],nor[take])
with tempfile.TemporaryDirectory() as tmp:
 with zipfile.ZipFile(base/'source.zip') as src, py7zr.SevenZipFile(io.BytesIO(src.read('supercar.7z'))) as car:
  car.extract(path=tmp,targets=['supercar.dae'])
 read(str(Path(tmp)/'supercar.dae'))
# The mod is an open cockpit. Add lightweight side glass, a rear pane and
# the inner faces of both compartments. Replace the dense lattice with slats.
for sign,s in [(1,'L'),(-1,'R')]:
 quad(('left' if sign>0 else 'right')+'.door'+s,[(sign*x,y,z) for x,y,z in [(.842,-1.01,1.04),(.824,.31,1.057),(.744,.314,1.422),(.75,-.551,1.425)]])
quad('rear',[(-.719,.304,1.04),(.715,.304,1.04),(.677,.305,1.417),(-.676,.305,1.417)])
for i in range(14):
 z=.385+.052*i
 quad('carbon',[(-1.046,2.21,z),(1.043,2.21,z),(1.043,2.21,z+.038),(-1.046,2.21,z+.038)])
quad('trim',[(-1.04,2.19,.385),(1.04,2.19,.385),(1.04,2.19,1.08),(-1.04,2.19,1.08)])
quad('trim',[(-.244,-2.457,.345),(.24,-2.457,.345),(.24,-2.457,.784),(-.244,-2.457,.784)])
quad('trim',[(-.489,-2.34,.68),(.489,-2.34,.68),(.685,-1.43,.86),(-.685,-1.43,.86)])
quad('trim',[(-.675,.39,.69),(.675,.39,.69),(.675,2.11,.69),(-.675,2.11,.69)])
quad('trim',[(-.83,-1.15,.245),(.83,-1.15,.245),(.83,.44,.245),(-.83,.44,.245)])
with zipfile.ZipFile(base/'shape.bin','w') as out:
 def write(name,raw):out.writestr(zipfile.ZipInfo(name),raw,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
 count=0
 for name,arrays in sorted(meshes.items()):
  v,i=np.unique(np.vstack(arrays),axis=0,return_inverse=True)
  write(name+'.v',v.astype('<i2').tobytes())
  write(name+'.i',i.astype('<u4').tobytes())
  count+=len(v)
 for n in ['COPYING','NOTICE.txt']:write(n,(base/n).read_bytes())
 print('Built',len(meshes),'surfaces with',count,'vertices')
