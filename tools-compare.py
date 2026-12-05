from PIL import Image, ImageFilter
import numpy as np, json, sys

REF='references/ref-001-image-186b8e6ee3f71a2ac1b1bb27007e0d23.png'
shot_path=sys.argv[1] if len(sys.argv)>1 else 'review/ref-match.png'
bbox_path=shot_path.replace('.png','.json')
out_prefix=sys.argv[2] if len(sys.argv)>2 else 'review/ref-cmp'

def srgb2lab(a):
    a=a/255.0
    a=np.where(a>0.04045, ((a+0.055)/1.055)**2.4, a/12.92)
    M=np.array([[0.4124,0.3576,0.1805],[0.2126,0.7152,0.0722],[0.0193,0.1192,0.9505]])
    xyz=a.reshape(-1,3)@M.T
    xyz=xyz/np.array([0.95047,1.0,1.08883])
    f=np.where(xyz>0.008856, xyz**(1/3), 7.787*xyz+16/116)
    L=116*f[:,1]-16; A=500*(f[:,0]-f[:,1]); B=200*(f[:,1]-f[:,2])
    return np.stack([L,A,B],1)

def lab_delta(a,b):
    return float(np.mean(np.linalg.norm(srgb2lab(np.array(a,float))-srgb2lab(np.array(b,float)),axis=1)))

def hist_sim(im1,im2):
    def h(im):
        a=np.clip(np.asarray(im.resize((256,144)).convert('RGB')).reshape(-1,3)//43,0,5)
        idx=a[:,0]*36+a[:,1]*6+a[:,2]
        c=np.bincount(idx,minlength=216).astype(float); return c/c.sum()
    h1,h2=h(im1),h(im2)
    return float(np.minimum(h1,h2).sum())

def ssim(a,b):
    a=a.astype(float); b=b.astype(float)
    mu1,mu2=a.mean(),b.mean(); v1,v2=a.var(),b.var(); cov=((a-mu1)*(b-mu2)).mean()
    c1,c2=(0.01*255)**2,(0.03*255)**2
    return float(((2*mu1*mu2+c1)*(2*cov+c2))/((mu1**2+mu2**2+c1)*(v1+v2+c2)))

def blurred_gray(im, s=6):
    return np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(s))).astype(float)

ref=Image.open(REF).convert('RGB'); W,H=ref.size
shot=Image.open(shot_path).convert('RGB').resize((W,H),Image.LANCZOS)
shot.save(out_prefix+'-resized.png')
# side by side
sbs=Image.new('RGB',(W*2+12,H),(14,59,63)); sbs.paste(ref,(0,0)); sbs.paste(shot,(W+12,0)); sbs.save(out_prefix+'-side.png')

regions={
 'sky':(350,0,800,200),
 'left_cliff':(0,80,280,480),
 'right_cliff':(880,100,1150,480),
 'water':(350,470,900,648),
 'boat':(380,270,680,520),
}
res={}
for k,box in regions.items():
    a=np.asarray(ref.crop(box)).reshape(-1,3).mean(0)
    b=np.asarray(shot.crop(box)).reshape(-1,3).mean(0)
    d=lab_delta(a,b)
    res[k]={'ref_rgb':[round(x,1) for x in a],'shot_rgb':[round(x,1) for x in b],'deltaE':round(d,1),
            'sim':round(max(0,1-d/50),3)}

pal=hist_sim(ref,shot)
# composition
def frac(im,fn):
    a=np.asarray(im).astype(float); r,g,b=a[...,0],a[...,1],a[...,2]
    return float(fn(r,g,b).mean())
def comp(im, shot_bbox=None):
    r,g,b=[np.asarray(im).astype(float)[...,i] for i in range(3)]
    sky=((b>r+10)&(b>140))[:int(H*0.45),:].mean()
    water=((g>r+10)&(b>r+5)&(g>90))[int(H*0.45):,:].mean()
    boat=shot_bbox
    if boat is None:
        boat={'cx':0.448,'w':0.235,'bottom':0.725}
    return {'sky':float(sky),'water':float(water),'boat':boat}
sb=json.load(open(bbox_path))['bbox'] if __import__('os').path.exists(bbox_path) else None
cr,cs=comp(ref),comp(shot,sb)
def close(a,b,scale):
    return max(0,1-abs(a-b)/scale)
comp_score=np.mean([
 close(cr['sky'],cs['sky'],0.18),
 close(cr['water'],cs['water'],0.18),
 close(cr['boat']['cx'],cs['boat']['cx'],0.18) if cs['boat'] else 0,
 close(cr['boat']['w'],cs['boat']['w'],0.18) if cs['boat'] else 0,
 close(cr['boat']['bottom'],cs['boat']['bottom'],0.18) if cs['boat'] else 0,
])
# HUD similarity
hud_left_ref=ref.crop((0,0,190,260)); hud_left_shot=shot.crop((0,0,190,260))
hud_right_ref=ref.crop((930,0,1150,160)); hud_right_shot=shot.crop((930,0,1150,160))
def panel_mask(im):
    a=np.asarray(im).astype(float); r,g,b=a[...,0],a[...,1],a[...,2]
    return (r<70)&(g>25)&(g<125)&(b>30)&(b<135)
def hud_score(r1,s1,r2,s2):
    m1=panel_mask(r1); m2=panel_mask(s1)
    iou=float((m1&m2).sum()/max(1,(m1|m2).sum()))
    c1=np.asarray(r1).astype(float).reshape(-1,3); c2=np.asarray(s1).astype(float).reshape(-1,3)
    d=lab_delta(c1.mean(0),c2.mean(0)); cs=max(0,1-d/60)
    m3=panel_mask(r2); m4=panel_mask(s2)
    iou2=float((m3&m4).sum()/max(1,(m3|m4).sum()))
    c3=np.asarray(r2).astype(float).reshape(-1,3); c4=np.asarray(s2).astype(float).reshape(-1,3)
    d2=lab_delta(c3.mean(0),c4.mean(0)); cs2=max(0,1-d2/60)
    return 0.6*(iou+iou2)/2+0.4*(cs+cs2)/2
hud=hud_score(hud_left_ref,hud_left_shot,hud_right_ref,hud_right_shot)
hud=max(0,min(1,hud))
ss=ssim(blurred_gray(ref),blurred_gray(shot))
region_sim=np.mean([v['sim'] for v in res.values()])
composite=100*(0.32*pal+0.28*region_sim+0.28*comp_score+0.12*hud)
result={'palette':round(pal,3),'regions':res,'region_sim':round(region_sim,3),
        'composition':{'ref':cr,'shot':cs,'score':round(comp_score,3)},
        'hud_ssim':round(hud,3),'pixel_blurred_ssim':round(ss,3),
        'composite_score':round(composite,1)}
print(json.dumps(result,indent=2,ensure_ascii=False))
open(out_prefix+'.json','w').write(json.dumps(result,indent=2,ensure_ascii=False))
