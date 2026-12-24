# armcheck.py <poses folder>: is every bent arm bent the way an elbow bends, and the hand turned no further than a forearm turns?
# off-hinge: degrees between the elbow's own hinge (read from the body at rest, in the upper arm's frame) and the axis the posed arm bends about.
# roll: the hand's turn about the forearm; 0 = thumb side toward the way the elbow bends, 90 = a full turn (palm up or palm down).
import sys; import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from arm import *
def run(folder):
    bad=[]
    for f in sorted(glob.glob(O+folder+'/*.json')):
        n=f.split('/')[-1][:-5];b=open(O+'bodies/'+n+'.glb','rb').read();k=struct.unpack('<I',b[12:16])[0];g=json.loads(b[20:20+k]);A=fk(g,{});B=fk(g,json.load(open(f))['bones']);r=[]
        for s in 'rl':
            U,L,H=['%s_%s'%(q,s) for q in('upperarm','lowerarm','hand')]
            ur,fr,up,fp=A[L][1]-A[U][1],A[H][1]-A[L][1],B[L][1]-B[U][1],B[H][1]-B[L][1]
            hinge=B[U][0]@A[U][0].T@un(np.cross(ur,fr)); off=ang(hinge,np.cross(up,fp)); bend=ang(up,fp)
            fd=un(fp); flex=un(np.cross(hinge,fd)); th=B['index_01_'+s][1]-B['pinky_01_'+s][1]; th=un(th-fd*(th@fd)); roll=np.degrees(np.arctan2(np.cross(flex,th)@fd,flex@th))
            sp=B['spine_03'][0]@A['spine_03'][0].T; r+= [bend,off,roll]
        flag=(r[0]>15 and r[1]>15) or abs(r[2])>95
        if flag: bad.append(n)
        print(n.ljust(20),'right bend %3.0f off-hinge %3.0f roll %4.0f | left bend %3.0f off-hinge %3.0f roll %4.0f'%tuple(r),'  <-- WRONG' if flag else '')
    print(len(bad),'of 48 wrong:',' '.join(bad))
if __name__=='__main__': run(sys.argv[1])
