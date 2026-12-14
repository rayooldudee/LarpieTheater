from math import sin,cos,pi
from pathlib import Path
# Original hand-built ornament silhouettes with a shared material palette.
material={
 'red':('#ff9e99','#cc2749','#620e36'),'gold':('#fff9c0','#e6ae4b','#815019'),
 'pine':('#b5efca','#23887a','#0b3f43'),'ice':('#f1ffff','#78d3f2','#3677bd'),
 'white':('#ffffff','#dfebf1','#819eae'),'berry':('#ffb4d4','#a9426c','#4c1c4f'),
 'blue':('#bff6ff','#2aa9e7','#244e9c'),'purple':('#ddc5ff','#795ec5','#342b73'),
 'wood':('#edb67a','#9d572b','#4e261b'),'jade':('#e4ff91','#85bd44','#346334'),
 'dark':('#a49cb6','#433648','#17131f'),'flame':('#fff1b5','#ff9c42','#b62e35'),
 'glass':('#d9ffff','#5dcbeb','#315f9b')}
defs=[]
for k,(a,b,c) in material.items():
 defs += [f'<linearGradient id="{k}" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="{a}"/><stop offset=".46" stop-color="{b}"/><stop offset="1" stop-color="{c}"/></linearGradient>',f'<radialGradient id="{k}g" cx=".3" cy=".25" r=".78"><stop stop-color="{a}"/><stop offset=".47" stop-color="{b}"/><stop offset="1" stop-color="{c}"/></radialGradient>']
defs += ['<linearGradient id="glassClear" x1=".1" y1="0" x2=".85" y2="1"><stop stop-color="#dbfaff" stop-opacity=".38"/><stop offset=".32" stop-color="#c6edff" stop-opacity=".04"/><stop offset=".77" stop-color="#84cafb" stop-opacity=".08"/><stop offset="1" stop-color="#b3d8ff" stop-opacity=".55"/></linearGradient>','<filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2"/></filter>','<linearGradient id="aurora"><stop stop-color="#75fbc8"/><stop offset=".5" stop-color="#a1ceff"/><stop offset="1" stop-color="#d994fe"/></linearGradient>']
def fill(c): return f'url(#{c})' if c in material or c.endswith('g') or c in ['glassClear','aurora'] else c
def p(d,c,stroke=None,width=1.2):return f'<path d="{d}" fill="{fill(c)}"'+(f' stroke="{fill(stroke)}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"' if stroke else '')+'/>'
def line(d,c,w=2):return p(d,'none',c,w)
def cir(x,y,r,c,stroke=None):return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill(c)}"'+(f' stroke="{fill(stroke)}" stroke-width="1"' if stroke else '')+'/>'
def ellipse(x,y,rx,ry,c):return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{fill(c)}"/>'
def rect(x,y,w,h,c,rx=2):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill(c)}"/>'
def group(body,x=0,y=0,a=0,s=1):return f'<g transform="translate({x} {y}) rotate({a}) scale({s})">{body}</g>'
def star(x,y,r,c='gold'):
 return group(p(f'M0 {-r} Q2 -2 {r} 0 Q2 2 0 {r} Q-2 2 {-r} 0 Q-2 -2 0 {-r}Z',c),x,y)
def glint(x,y,r,c):return f'<g opacity=".65" filter="url(#glow)">{cir(x,y,r,c)}</g>'+cir(x,y,r*.48,circol(c))+cir(x-r*.12,y-r*.16,r*.15,'#ffffff')
def circol(c):return c
def bow(x,y,c='red',s=1):
 return group(p('M0 0Q-18 -15 -19 -4Q-20 8 0 1Q19 8 19 -4Q18 -15 0 0',c,'#852e42')+p('M-2 2L-13 17 -5 13 -1 15 2 2 M2 2L14 15 6 13 3 16 0 2',c)+cir(0,0,4, c+'g' if c in material else c)+line('M-15 -4L-4 0M4 0L15 -4','#fff6a8',.7),x,y,0,s)
def bulb(x,y,a,c):
 return group(rect(-3,-4,6,5,'dark',1)+f'<g opacity=".6" filter="url(#glow)">{ellipse(0,5,7,9,c)}</g>'+p('M-3 0Q-8 6 -4 12Q0 17 4 12Q8 6 3 0Z',c+'g')+line('M-3 3Q-5 7 -2 10','#ffffff',1),x,y,a,.8)
def leaf(x,y,a,s=1):
 return group(p('M0 1Q-17 -6 -12 -18Q-8 -13 -5 -14Q-5 -23 3 -30Q6 -22 8 -19Q13 -23 17 -17Q18 -7 0 1Z','pine','#276e59',.8)+line('M0 0Q3 -10 3 -25M2 -12L-6 -17M3 -17L11 -18','#a5dca4',.8),x,y,a,s)
def pineSprig(x,y,a,s=1):
 t=line('M0 0L0 -30','#986342',2.4)
 for q in range(4,28,6):t+=p(f'M0 {-q}L-12 {-q-13} -3 {-q-1} -17 {-q-3}Z','pine')+p(f'M0 {-q}L12 {-q-13} 3 {-q-1} 17 {-q-3}Z','pine')
 return group(t,x,y,a,s)
def snowflake(x,y,s=1):
 t=''
 for a in range(0,360,60):t+=group(line('M0 0V-14M0 -8L-4 -12M0 -8L4 -12','#acf3ff',1.8)+cir(0,-14,1.4,'white'),0,0,a)
 return group(t,x,y,0,s)
def crystal(x,y,a,s=1):
 return group(p('M0 0L-8 -9 -6 -26 0 -36 7 -24 9 -8Z','ice','#a6f3ff',.9)+p('M0 -36L0 0 -8 -9 -6 -26Z','#bdefff')+p('M0 -36L7 -24 9 -8 0 0 2 -24Z','blue')+line('M0 -34L-3 -24L-1 -10','#f7ffff',.9),x,y,a,s)
def hat(c='red'):
 return p('M11 37Q6 13 23 7Q40 1 58 12L77 19Q53 20 49 39Z',c,'#642c40',1.8)+p('M19 31Q14 16 28 11Q37 8 47 13Q32 13 29 26Z','#ffffff28')+p('M9 34Q25 30 45 34L56 38Q58 43 53 48Q32 40 12 45Q6 43 9 34Z','white','#bdd5dd',.8)+cir(76,19,8,'whiteg')+cir(73,16,2,'#fff')
arts=[]
# 01 Velvet Santa: asymmetrical cap, plush fur highlights.
arts.append(group(hat(),1,-3,-10,1)+star(99,23,5,'gold'))
# 02 real wire and glass bulbs; no avatar obstruction.
wire=line('M16 23C45 -1 82 -4 105 25S122 82 92 106S24 121 9 88S-4 48 16 23Z','#538975',2)
for x,y,a,c in [(17,23,-60,'red'),(42,9,-170,'blue'),(72,8,170,'gold'),(103,28,120,'berry'),(110,61,95,'pine'),(97,98,50,'gold'),(62,112,0,'red'),(26,101,-42,'blue'),(10,69,-86,'purple')]:wire+=bulb(x,y,a,c)
arts.append(wire)
# 03 Pine wreath, berry clusters, ribbon.
w=cir(60,60,47,'none','pine').replace('stroke-width="1"','stroke-width="11"')
for a in range(0,360,15):
 x=60+49*sin(a*pi/180);y=60-49*cos(a*pi/180);w+=leaf(x,y,a+72,.40)+pineSprig(x,y,a+110,.48)
for a in range(8,360,30):
 x=60+44*sin(a*pi/180);y=60-44*cos(a*pi/180);w+=leaf(x,y,a+78,.34)
for x,y in [(21,26),(100,45),(30,98),(86,99)]:w+=cir(x,y,4,'redg')+cir(x+5,y-2,3,'redg')+cir(x-1,y-1,1,'#fff7cb')
arts.append(w+bow(60,105,'red',.8))
# 04 snow globe
arts.append(cir(60,54,50,'glassClear','ice')+line('M18 54Q18 17 48 10M96 18Q113 35 107 61','#d8faff',3)+p('M12 93Q60 105 108 93L103 112Q60 124 17 112Z','gold','#fff5da')+ellipse(60,95,47,8,'whiteg')+p('M13 91Q30 86 43 95Q64 85 87 95L107 91Q64 107 13 96Z','white')+snowflake(88,24,.48)+snowflake(26,69,.35))
# 05 candy canes, visible stripes with reflection
cane=line('M18 103V36Q18 9 39 9Q56 9 57 30','red',13)+line('M18 103V36Q18 9 39 9Q56 9 57 30','white',10)
for d in ['M13 96L23 100','M13 77L23 82','M13 58L23 63','M14 38L24 43','M20 20L29 27','M37 4L39 15','M51 14L58 20','M52 29L62 29']:cane+=line(d,'red',5)
arts.append(group(cane,-1,-2,-5,.85)+group(cane,120,-2,5,-.85) if False else group(cane,0,0,-7,.9)+group(cane,119,0,7,.9).replace('scale(0.9)','scale(-0.9 0.9)')+bow(60,104,'berry',.7))
# 06 antlers
ant=line('M38 28Q17 18 13 2M24 19L8 16M18 13L24 3M32 24L31 8','gold',7)+line('M38 26Q18 16 15 4M24 18L10 15','#fff1b4',1)
arts.append(ant+'<g transform="translate(120 0) scale(-1 1)">'+ant+'</g>'+ellipse(23,34,12,5,'wood')+ellipse(97,34,12,5,'wood')+cir(60,106,8,'redg')+cir(57,103,2,'#fff4d1'))
# 07 snowman in lower corner
snowman=cir(0,21,15,'whiteg')+cir(0,3,12,'whiteg')+p('M-12 -7L-12 -16 9 -16 9 -7 M-16 -7H15V-4H-16Z','dark')+cir(-4,1,1.6,'#302738')+cir(4,1,1.6,'#302738')+p('M0 4L12 7 0 8Z','flame')+line('M-9 12Q0 16 9 12','red',5)+p('M5 12L9 25 15 24 10 12Z','red')+cir(0,20,1.8,'dark')+cir(0,29,1.8,'dark')+line('M-12 19L-24 8M12 19L24 9','wood',2.2)
arts.append(group(snowman,92,81,13,.9)+snowflake(16,15,.8)+snowflake(10,57,.45)+star(51,103,4,'ice'))
# 08 ornament hangs over right side, chain
orn=line('M90 3V20','gold',2)+rect(84,19,12,7,'gold')+cir(90,44,20,'redg','gold')+line('M73 38Q90 49 107 38M73 48Q90 59 107 48','#f9d89d',1.9)+ellipse(83,34,5,3,'#ffcfb8')+star(90,46,8,'gold')
arts.append(orn+pineSprig(20,26,-50,.83)+star(19,103,7,'gold'))
# 09 fir tree with bulbs
fir=p('M0 -34L-18 -11 -10 -12 -27 5 -16 4 -31 21H31L16 4 27 5 10 -12 18 -11Z','pine','#167260')+rect(-5,21,10,9,'wood',1)+line('M-12 -11Q0 0 16 -5M-19 5Q2 19 22 9','#f0cf91',2)+star(0,-36,7,'gold')+cir(-12,5,3,'redg')+cir(13,12,3,'blueg')+cir(2,-10,3,'goldg')+cir(-21,17,3,'goldg')
arts.append(group(fir,93,85,8,.85)+pineSprig(29,22,-35,.6)+star(16,83,5,'gold'))
# 10 wrapped gift layered in isometric facets
gift=p('M-23 -17L2 -24 22 -14 23 16 0 26 -23 15Z','berry','#dd9cae')+p('M-23 -17L0 -8 22 -14 23 16 0 26 0 -8Z','red')+p('M-5 -21L3 -23 22 -14 16 -12 -4 -17Z','gold')+p('M-5 -10L3 -7 3 24 -5 21Z','gold')+p('M15 -12L22 -14 23 16 16 19Z','gold')+bow(0,-14,'gold',.8)
arts.append(group(gift,91,88,11,.88)+star(15,16,6,'gold')+star(45,106,4,'gold'))
# 11 Gingerbread figure with glaze, outside face
cookie=p('M0 -24C-12 -24 -15 -12 -10 -7L-26 2Q-34 9 -26 15L-12 10 -16 27Q-11 34 -3 28L0 17 4 28Q12 35 17 27L12 10 26 15Q34 9 26 2L10 -7Q15 -12 12 -21Q7 -26 0 -24Z','wood','#e6ad82',1)+line('M-25 6L-20 10M20 10L25 6M-12 25L-6 27M6 27L12 25','#fff8df',2.2)+cir(-4,-14,1.8,'#fff')+cir(4,-14,1.8,'#fff')+line('M-4 -8Q0 -4 4 -8','#fff',1.5)+bow(0,-2,'red',.36)+cir(0,7,2,'pineg')+cir(0,13,2,'redg')
arts.append(group(cookie,92,86,15,.8)+star(14,21,5,'gold')+star(21,95,4,'gold'))
# 12 knit scarf
scarf=p('M15 87Q55 107 103 85L109 101Q58 123 11 102Z','red','#a3476a')+p('M78 102L96 97 108 116 89 119Z','berry')+line('M17 91Q60 109 102 91','#ffd9b6',2.3)+line('M19 99Q60 115 104 99','#ffe6c5',1.5)
for x in range(29,94,9):scarf+=line(f'M{x} 100l3 4','#eaaab9',1)
for x in range(91,108,4):scarf+=line(f'M{x} 115l2 4','#e3b0ca',1.5)
arts.append(scarf+snowflake(17,20,.6)+snowflake(103,20,.55))
# 13 stocking with snow cuff
sock=p('M-10 -26L12 -26 12 -2Q12 8 26 11Q30 24 15 28L-4 20Q-11 14 -10 3Z','red','#923356')+p('M10 -3Q5 8 -1 13Q3 22 15 28Q30 24 26 11Q12 8 12 -2Z','berry')+rect(-13,-30,28,10,'white',4)+line('M-7 -14L7 -14M-6 -11L6 -11','#f3cdbc',1.7)+star(0,1,7,'gold')
arts.append(group(sock,96,83,-12,.89)+star(11,19,5,'gold')+pineSprig(23,25,-35,.55))
# 14 Holly
arts.append(leaf(15,28,110,.7)+leaf(22,26,-135,.8)+leaf(23,25,-45,.7)+cir(23,28,5,'redg')+cir(18,31,4,'redg')+cir(29,30,4,'redg')+leaf(101,96,20,.8)+leaf(100,96,120,.8)+leaf(100,96,220,.65)+cir(100,96,5,'redg')+cir(96,101,4,'redg')+cir(104,101,4,'redg'))
# 15 frost crown of crystallized snow
arts.append(p('M10 28Q20 5 42 8Q61 -1 81 8Q101 9 111 28L100 23 94 31 83 18 73 24 57 12 41 23 30 17 22 32Z','white','ice')+crystal(20,34,-35,.72)+crystal(42,19,-15,.65)+crystal(75,18,18,.62)+crystal(100,35,32,.8)+snowflake(18,99,.64)+snowflake(103,100,.62))
# 16 mischievous cap: original jade silhouette (no character likeness)
arts.append(group(hat('jade'),8,-1,-10,.9)+p('M13 35Q5 40 8 54L22 44 19 35Z','jade')+p('M101 10Q115 12 105 28Q100 35 91 30Q102 24 97 19Z','jade','gold')+bow(95,101,'jade',.6))
# 17 folkloric dark horns with copper bells
horn=p('M21 43Q-2 19 17 2Q22 26 42 28L39 42Z','dark','#b6a1b6')+line('M12 10Q10 24 32 37','#ceb5c1',1.8)+line('M14 18L22 15M19 27L27 23M30 35L36 30','#94768e',2)
arts.append(horn+'<g transform="translate(120 0) scale(-1 1)">'+horn+'</g>'+line('M12 72Q60 126 109 72','#7c563c',3)+cir(35,103,7,'goldg')+line('M31 106H39','#512631',1.8)+cir(85,103,7,'goldg')+line('M81 106H89','#512631',1.8)+star(60,112,5,'red'))
# 18 firelight
flame=p('M-17 14Q-30 0 -12 -19Q-10 -4 -5 -5Q7 -20 2 -35Q29 -17 22 3Q22 23 0 25Q-11 25 -17 14Z','flame')+p('M-7 17Q-15 7 0 -7Q-2 4 8 7Q17 21 0 23Z','gold')+ellipse(0,25,18,3,'dark')
arts.append(group(flame,98,90,9,.7)+group(flame,20,92,-12,.52)+star(15,14,6,'gold')+star(105,19,5,'flame')+cir(38,111,2,'gold')+cir(80,113,2,'flame'))
# 19 Aurora ring (layered silk ribbons)
arts.append('<g opacity=".55" filter="url(#glow)">'+line('M12 56Q6 11 43 7T103 24Q122 62 98 99T28 110Q3 95 12 56Z','aurora',8)+'</g>'+line('M14 60Q3 17 43 10T102 24Q122 63 97 100T29 108Q5 97 14 60Z','aurora',4)+line('M8 51Q18 14 49 8Q85 -3 110 37M110 75Q97 113 56 113Q22 117 11 85','#a9e9ff',1.6)+star(12,31,6,'ice')+star(108,87,6,'purple'))
# 20 ice palace
arts.append(crystal(16,38,-28,.85)+crystal(12,61,-62,.65)+crystal(101,40,28,.9)+crystal(108,70,65,.74)+crystal(29,102,-140,.62)+crystal(95,102,136,.7)+star(60,9,7,'ice'))
# 21 snow stars with pale blue glow
s=''
for x,y,r in [(18,16,8),(49,8,4),(95,18,8),(108,49,5),(103,91,9),(59,112,5),(20,103,7),(8,61,5)]:
 s+=f'<g opacity=".7" filter="url(#glow)">{star(x,y,r*1.5,"ice")}</g>'+star(x,y,r,'white')+cir(x+r,y-r,1.6,'ice')
arts.append(s+snowflake(13,37,.35)+snowflake(107,67,.42))
# 22 star and manger, restrained non-caricature silhouette
manger=p('M-27 -7L27 -7 19 9H-19Z','wood','#f1c98c',1)+line('M-18 9L-27 18M18 9L27 18M-18 12L18 12','wood',4)+p('M-27 -8Q-12 -17 0 -12Q17 -19 27 -8Z','gold')+p('M-12 -12Q-6 -21 7 -17L14 -11Z','white')+cir(-8,-16,4,'goldg')
arts.append(star(60,12,12,'gold')+star(31,16,3,'gold')+star(88,20,3,'gold')+group(manger,60,98,0,.9))
# 23 nine-light hanukkiah, eight symmetrical branches + elevated shamash.
h=line('M60 113V83M20 88Q20 106 60 109Q100 106 100 88M30 84Q30 101 60 105Q90 101 90 84M40 80Q40 97 60 102Q80 97 80 80M50 77Q50 94 60 98Q70 94 70 77M50 117H70','gold',2.6)
for i,x in enumerate([20,30,40,50,60,70,80,90,100]):
 y=[88,84,80,77,69,77,80,84,88][i];h+=rect(x-2,y-8,4,9,'blue',1)+p(f'M{x} {y-10}Q{x-4} {y-14} {x} {y-20}Q{x+4} {y-14} {x} {y-10}Z','goldg')
arts.append(h+star(20,15,5,'blue')+star(99,15,5,'blue'))
# 24 lantern with flame and beveled glass
lantern=rect(-12,-22,24,35,'glassClear',4)+rect(-15,10,30,6,'gold',2)+p('M-17 -21L-10 -28H10L17 -21Z','gold')+line('M-6 -28V-32Q0 -39 6 -32V-28','gold',2)+line('M-12 -20V10M12 -20V10M0 -20V10','#d8b66f',2)+rect(-4,-4,8,13,'white',1)+p('M0 -7Q-6 -14 0 -19Q6 -13 0 -7Z','flame')+star(0,-13,5,'gold')
arts.append(group(lantern,96,88,9,.83)+star(16,15,7,'gold')+star(20,95,3,'gold'))
assert len(arts)==24
svg='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 720 480"><defs>'+''.join(defs)+'</defs>'
for i,art in enumerate(arts):svg+=f'<svg x="{(i%6)*120}" y="{(i//6)*120}" width="120" height="120" viewBox="0 0 120 120" overflow="hidden"><g>{art}</g></svg>'
svg+='</svg>'
(Path(__file__).resolve().parent.parent / 'public/brand/holiday-cosmetics.svg').write_text(svg)
