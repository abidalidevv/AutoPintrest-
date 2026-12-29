export class Queue {
  constructor(name){this.name=name;this.map=new Map()}
  async add(name,data,opts){const id=opts?.jobId??String(this.map.size+1);const j={id,name,data,opts,remove:async()=>this.map.delete(id)};this.map.set(id,j);return j}
  async addBulk(list){return Promise.all(list.map(x=>this.add(x.name,x.data,x.opts)))}
  async getJob(id){return this.map.get(id)}
  async close(){}
}
export class Worker {constructor(){throw Error('no live worker')}}
export class Job {}
export class DelayedError extends Error {}
