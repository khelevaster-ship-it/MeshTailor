from PIL import Image,ImageDraw,ImageFont
S=720;o=Image.new('RGB',(3*S+80,2*(S+90)+150),(229,221,204));d=ImageDraw.Draw(o);f=lambda s:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',s);ink=(58,44,32)
d.text((40,40),'Stone Age shoes, one pair for each climate',font=f(54),fill=ink)
for i,(n,a) in enumerate([('farmer_temperate','Temperate: one-piece laced shoe'),('hunter_grassland','Grassland: laced shoe'),('farmer_mountain','Mountain: ankle boot'),('farmer_cold_forest','Cold forest: tall boot, fur top'),('hunter_hot_dry','Hot and dry: sandal'),('fisher_hot_wet','Hot and wet: sandal')]):
    x,y=40+(i%3)*S,140+(i//3)*(S+90);p=Image.open(f'f_{n}.png').convert('RGBA').resize((S-20,S-20),Image.LANCZOS);b=Image.new('RGB',(S-20,S-20),(214,205,186));b.paste(p,(0,0),p);o.paste(b,(x,y));d.text((x+(S-20)//2,y+S+18),a,font=f(29),fill=ink,anchor='mm')
import os;os.makedirs('/mnt/project-files/art/meshtailor_shoes_2026-12-22',exist_ok=True);o.save('/mnt/project-files/art/meshtailor_shoes_2026-12-22/stone_age_shoes.jpg',quality=92);o.resize((1120,850)).save('sheet.jpg')
