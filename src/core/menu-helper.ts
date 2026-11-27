// DisplayHelperText starts at 300, drops two units after each >10 ms
// pause-clock step and clamps to the byte range when submitting the text.
export function helperFadeAlpha(started:number,now:number){
  return Math.max(0,Math.min(255,300-2*Math.floor(Math.max(0,now-started)/11)))
}
