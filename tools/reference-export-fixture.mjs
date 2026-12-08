// Independent reader used by numerical and actual-download witnesses. This is
// qualification tooling, not a parser or import format in the application.
import assert from 'node:assert/strict';
export function parseReferenceCSV(text){
  const table=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'&&text[i+1]==='"'){field+='"';i++;}
      else if(c==='"')quoted=false;
      else field+=c;
    }else if(c==='"'){
      assert.equal(field,'','opening quote starts a CSV field');quoted=true;
    }else if(c===','){row.push(field);field='';}
    else if(c==='\r'||c==='\n'){
      if(c==='\r'&&text[i+1]==='\n')i++;
      row.push(field);table.push(row);row=[];field='';
    }else field+=c;
  }
  assert.equal(quoted,false,'all CSV strings close');
  if(field!==''||row.length){row.push(field);table.push(row);}
  assert.ok(table.length>1,'reference CSV contains a header and samples');
  const headers=table.shift();assert.equal(new Set(headers).size,headers.length,'unique column names');
  assert.ok(headers.every(Boolean),'nonempty column names');
  const rows=table.map(cells=>{
    assert.equal(cells.length,headers.length,'rectangular CSV rows');
    assert.ok(cells.every(value=>!['NaN','Infinity','-Infinity','undefined','null'].includes(value)),'no fake numeric values');
    return Object.fromEntries(headers.map((key,i)=>[key,cells[i]]));
  });
  return {headers,rows};
}
