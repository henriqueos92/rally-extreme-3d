// Velocidade atual da CPU: valida se uma medição foi feita com a máquina livre.
const f = () => { const t = performance.now(); let s = 0; for (let i = 0; i < 3e7; i++) s += Math.sqrt(i); return performance.now() - t; }; f(); console.log(Math.round(Math.min(f(), f())));
