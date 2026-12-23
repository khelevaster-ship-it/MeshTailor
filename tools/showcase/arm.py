import json,struct,glob,sys,numpy as np
O='/mnt/project-files/art/meshtailor_professions_2026-12-22/'
def R(q):
    x,y,z,w=np.array(q)/np.linalg.norm(q);return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def fk(g,ov):
    par={c:i for i,n in enumerate(g['nodes']) for c in n.get('children',[])};W={}
    def w(i):
        if i in W: return W[i]
        n=g['nodes'][i];o=ov.get(n.get('name'),n);r=R(o.get('rotation',n.get('rotation',[0,0,0,1])));t=np.array(o.get('translation',n.get('translation',[0,0,0])),float)
        if i in par: a,b=w(par[i]);W[i]=(a@r,a@t+b)
        else: W[i]=(r,t)
        return W[i]
    return {n['name']:w(i) for i,n in enumerate(g['nodes']) if 'name' in n}
un=lambda v:v/np.linalg.norm(v);ang=lambda a,b:np.degrees(np.arccos(np.clip(un(a)@un(b),-1,1)))
def twist(q,ax): # signed twist about ax of rotation matrix
    v=np.array([q[2,1]-q[1,2],q[0,2]-q[2,0],q[1,0]-q[0,1]]);w=np.sqrt(max(0,1+np.trace(q)))/2; v=v/(4*w) if w>1e-3 else v; return np.degrees(2*np.arctan2(v@ax,w))
def go(folder,names):
  for n in names:
    b=open(O+'bodies/'+n+'.glb','rb').read();k=struct.unpack('<I',b[12:16])[0];g=json.loads(b[20:20+k]);A=fk(g,{});j=json.load(open(O+folder+'/'+n+'.json'));B=fk(g,j['bones'])
    out=[]
    for s in 'rl':
        u,l,h='upperarm_'+s,'lowerarm_'+s,'hand_'+s
        ur,fr=A[l][1]-A[u][1],A[h][1]-A[l][1];up,fp=B[l][1]-B[u][1],B[h][1]-B[l][1]
        hr=A[u][0].T@un(np.cross(ur,fr)); hp=B[u][0].T@un(np.cross(up,fp))   # bend axis in the upper arm's own frame
        ax=un(A[l][0].T@fr); q=A[l][0].T@A[u][0]@B[u][0].T@B[l][0]  # elbow local, rel to rest, in lowerarm rest frame
        q2=A[h][0].T@A[l][0]@B[l][0].T@B[h][0];axh=un(A[h][0].T@fr)
        qs=A[u][0].T@A['spine_03'][0]@B['spine_03'][0].T@B[u][0];axu=un(A[u][0].T@ur)
        out.append(f"{s}: bend {ang(up,fp):.0f} (rest {ang(ur,fr):.0f}) off-hinge {ang(hr,hp):.0f} foretwist {twist(q,ax):.0f} handtwist {twist(q2,axh):.0f} humtwist {twist(qs,axu):.0f}")
    print(n.ljust(20),' | '.join(out))
if __name__=='__main__':
    go(sys.argv[1],sys.argv[2:] or [f.split('/')[-1][:-5] for f in sorted(glob.glob(O+sys.argv[1]+'/*.json'))])
