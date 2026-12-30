# A separate tax calculator, written a different way (rupee bands as integers, brute force over set-off order),
# to check engine.js. Reads cases on stdin, prints total tax for each.
import json,sys
from itertools import permutations
from fractions import Fraction as F
def band(x,reg,basic):
    x=F(x)
    if reg=='new':
        t=F(0)
        for start,step in ((400000,5),(800000,5),(1200000,5),(1600000,5),(2000000,5),(2400000,5)): t+=max(F(0),x-start)*step/100
        return t
    t=max(F(0),x-1000000)*F(30,100)+max(F(0),min(x,1000000)-500000)*F(20,100)
    return t+max(F(0),min(x,500000)-basic)*F(5,100)
def tax(slab,s20,lA,lO,vda,div,reg,basic):
    TI=int((slab+s20+lA+lO+vda)/10+F(1,2))*10
    free=400000 if reg=='new' else basic
    gap=max(0,free-slab); a=max(0,s20-gap); gap-=s20-a; b=max(0,lO-gap); gap-=lO-b; c0=max(0,lA-125000); c=max(0,c0-gap)
    n=band(slab,reg,basic); g20=F(a,5); gO=F(b,8); gA=F(c,8); v=F(vda*3,10)
    if reg=='new': reb=min(n,60000) if TI<=1200000 else max(F(0),n-(TI-1200000))
    else: reb=min(F(12500),n+g20+gO+v) if TI<=500000 else 0
    base=n+g20+gO+gA+v-reb
    cap=g20+gO+gA+(n*min(F(1),F(div,slab)) if slab else 0); other=TI-s20-lA-lO-div
    r=F(0)
    if TI>5000000:r=F(10,100)
    if TI>10000000:r=F(15,100)
    c15=min(r,F(15,100))
    if TI>20000000 and other>20000000:r=F(25,100)
    if reg=='old' and other>50000000:r=F(37,100)
    return TI,base,(base-cap)*r+cap*c15
def total(slab,s20,lA,lO,vda,div,reg,basic):
    TI,base,sc=tax(slab,s20,lA,lO,vda,div,reg,basic)
    for e in (5000000,10000000,20000000,50000000):
        nxt={5000000:10000000,10000000:20000000,20000000:50000000,50000000:10**15}[e]
        if reg=='new' and e==20000000:nxt=10**15
        if reg=='new' and e==50000000:continue
        if e<TI<=nxt and sc>0:
            cut=TI-e; v=[slab,vda,s20,lO,lA]
            for i in range(5):
                u=min(cut,v[i]); v[i]-=u; cut-=u
            _,b2,s2=tax(v[0],v[2],v[4],v[3],v[1],min(div,v[0]),reg,basic)
            sc=min(sc,max(F(0),b2+s2+(TI-e)-base))
    return int((base+sc)*F(104,100)+F(1,2))
def case(f,reg,age):
    g=lambda k:f.get(k,0)
    basic={'under60':250000,'60to79':300000,'80plus':500000}[age]; new=reg=='new'
    s=max(0,g('grossSalary')-g('exemptBoth')-(0 if new else g('exemptOldOnly'))); s-=min(s,75000 if new else 50000); s=max(0,s-(0 if new else g('profTax')))
    hp=g('hpIncome')-(0 if new else min(200000,g('hpSelfInterest')))
    biz=g('foProfit')-g('foExpenses')+g('othBiz'); sp=g('specProfit')-g('specExpenses')
    os=g('savInt')+g('fdInt')+g('refundInt')+g('dividend')+g('otherInc')
    best=None
    # only heads that hold a profit can change the answer, so only their orders are tried
    pos=lambda ks,m:[k for k in ks if m[k]>0]
    cgs={'A':g('stcg20'),'S':g('stcgSlab'),'O':g('ltcgOther'),'L':g('ltcg112A')}
    needs=min(g('stcg20'),g('stcgSlab'))<0 or g('bfSTCL')>0
    seen={}
    for co in permutations(pos('ASOL',cgs)) if needs else [tuple('ASOL')]:
      for bo in permutations(pos(('os','hp','S','A','O','L'),{**cgs,'os':os,'hp':hp})) if biz<0 else [()]:
        p={'sal':s,'hp':max(0,hp),'biz':max(0,biz),'sp':max(0,sp),'A':max(0,g('stcg20')),'S':max(0,g('stcgSlab')),'L':max(0,g('ltcg112A')),'O':max(0,g('ltcgOther')),'os':max(0,os)}
        def eat(l,o):
            for k in o:
                u=min(l,p[k]);p[k]-=u;l-=u
            return l
        eat(max(0,-g('ltcg112A'))+max(0,-g('ltcgOther')),'OL'); eat(max(0,-g('stcg20'))+max(0,-g('stcgSlab')),co); eat(max(0,-sp),['sp'])
        left=eat(max(0,-biz),['sp'])
        if not new: eat(min(200000,max(0,-hp)),['sal','os','biz','sp','S','A','O','L'])
        eat(left,bo); eat(g('bfBiz'),['biz','sp']); eat(g('bfSpec'),['sp']); eat(g('bfHP'),['hp']); eat(g('bfLTCL'),'OL'); eat(g('bfSTCL'),co)
        slab=p['sal']+p['hp']+p['biz']+p['sp']+p['S']+p['os']
        d=min(g('d80CCD2'),int(F(14*g('grossSalary'),100)+F(1,2)))
        if not new:
            d+=min(150000,g('d80C'))+min(50000,g('d80CCD1B'))+min(100000,g('d80D'))+g('d80G')+g('dOther')
            d+=min(10000,g('d80TTA'),g('savInt')) if age=='under60' else min(50000,g('d80TTA'),g('savInt')+g('fdInt'))
        slab-=min(d,slab)
        key=(slab,p['A'],p['L'],p['O'],p['os'])
        if key in seen: continue
        seen[key]=1
        t=total(slab,p['A'],p['L'],p['O'],g('vda'),min(g('dividend'),p['os'],slab),reg,basic)
        if best is None or t<best:best=t
    return best
print(json.dumps([case(c['f'],c['regime'],c['age']) for c in json.load(sys.stdin)]))
