import {pathToFileURL} from 'node:url';
const point=(css,x=.5,y=.5)=>({target:{css},x,y});
const drag=(id,from,to,durationMs=950,input='mouse')=>({id,action:'drag',from,to,durationMs,input});
export function demo(url='http://127.0.0.1:4179/'){
 return {version:1,status:'draft',feature:'Gesture studio',viewport:{width:1280,height:720},url,steps:[
  {id:'open',action:'goto',url},
  drag('rotate',point('#orbit'),point('#orbit',.1),1200),
  drag('add',point('#star'),point('#orbit',.5,.45)),
  drag('move',point('#orbit',.5,.45),point('#orbit',.77,.7)),
  drag('pan',point('#map',.08,.15),point('#map',.47,.55)),
  drag('crop',point('#handle'),point('#map',.9,.89)),
  drag('sort',point('#list b:last-child'),point('#list b:first-child')),
  drag('transfer',point('#list b:last-child'),point('#other')),
  drag('level',point('#slider',.21),point('#slider',.79)),
  drag('swipe',point('#slides',.8),point('#slides',.2),430,'touch'),
  {id:'result',action:'assert_text',target:{css:'#swipe'},value:'2 / 3'}
 ]};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(demo(),null,2));
