// Local, original art. Coordinates index a single 6 × 4 vector atlas.
export const DECORATIONS = Object.freeze([
 ['santa','Velvet Santa','Crimson velvet and fleece','Christmas'],
 ['lights','Midnight lights','Jewel-toned glass bulbs','Christmas'],
 ['wreath','Evergreen wreath','Pine, berries and a ribbon','Christmas'],
 ['globe','Snow globe','Crystal dome and silver plinth','Winter'],
 ['candy','Peppermint twist','Glossy striped candy','Christmas'],
 ['reindeer','Reindeer','Golden antlers and red nose','Christmas'],
 ['snowman','Snow morning','Snowman, carrot and coal','Winter'],
 ['ornament','Gilded ornament','Lacquer and filigree','Christmas'],
 ['tree','Tannenbaum','Little illuminated fir','Christmas'],
 ['gift','Midnight gift','A satin-wrapped present','Christmas'],
 ['gingerbread','Gingersnap','Spiced cookie and icing','Christmas'],
 ['scarf','Winter knit','Warm woven scarf','Winter'],
 ['stocking','By the chimney','Velvet stocking and trim','Christmas'],
 ['holly','Holly & berry','Glossy winter greenery','Christmas'],
 ['frost','First frost','Snow-laden crystal crown','Winter'],
 ['mischief','Green mischief','Jade velvet and a sly curl','Whimsical'],
 ['krampus','Midwinter folklore','Obsidian horns and bells','Whimsical'],
 ['hearth','Fireside','Amber embers and sparks','Winter'],
 ['aurora','Northern lights','Silky polar ribbons','Winter'],
 ['crystal','Ice palace','Faceted glacial crystals','Winter'],
 ['snowfall','Snowfall','A jeweled flurry of stars','Winter'],
 ['nativity','Star of Bethlehem','A quiet star above a manger','Traditions'],
 ['hanukkah','Festival of Lights','Nine candles in a gold hanukkiah','Traditions'],
 ['candle','Winter lantern','A warm candle in a brass lantern','Traditions']
].map(([id,name,description,group],index)=>Object.freeze({id,name,description,group,index})));
export const FRAMES = Object.freeze([['none','No frame'],['gold','Champagne gold'],['pine','Evergreen'],['ice','Glacier'],['aurora','Aurora'],['ember','Fireside'],['berry','Mulberry']].map(([id,name])=>Object.freeze({id,name})));
export const EFFECTS = Object.freeze([['none','No effect'],['frost','First snowfall'],['aurora','Polar night'],['ember','Firelight'],['lights','Festive marquee']].map(([id,name])=>Object.freeze({id,name})));
export const COSMETIC_DEFAULTS = Object.freeze({avatarDecoration:'none',avatarFrame:'none',profileEffect:'none',holidayDecorEnabled:true});
export function validCosmetics(value) {
 return value && typeof value === 'object' &&
 ['none',...DECORATIONS.map(d=>d.id)].includes(value.avatarDecoration) &&
 FRAMES.some(f=>f.id===value.avatarFrame) && EFFECTS.some(e=>e.id===value.profileEffect) &&
 typeof value.holidayDecorEnabled==='boolean';
}
export function normalizeCosmetics(value) {return validCosmetics(value)?{
 avatarDecoration:value.avatarDecoration,avatarFrame:value.avatarFrame,profileEffect:value.profileEffect,holidayDecorEnabled:value.holidayDecorEnabled
}: {...COSMETIC_DEFAULTS};}
