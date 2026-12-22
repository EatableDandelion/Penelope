
export class ForwardPipeline
{
  constructor(renderer)
  {
    this.renderer = renderer; 
  }

  render(camera, passFilter, count, targetFboID, clearTarget = true) 
  {
    this.renderer.beginViewport(camera, targetFboID, clearTarget);
    this.renderer.drawPassRange(0, count, passFilter);
  }
}
