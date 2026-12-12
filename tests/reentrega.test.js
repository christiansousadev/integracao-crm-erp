import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import net from "node:net";
import { setTimeout as esperar } from "node:timers/promises";
import pg from "pg";

async function portaLivre() {
  const listener=net.createServer();
  listener.listen(0,"127.0.0.1");
  await once(listener,"listening");
  const porta=listener.address().port;
  listener.close();
  await once(listener,"close");
  return porta;
}

async function garantirSaude(url) {
  for (let i=0; i<100; i++) {
    try {if((await fetch(url+"/health")).ok) return;} catch {}
    await esperar(100);
  }
  throw Error("Serviço isolado não iniciou");
}

async function post(url, corpo) {
  return fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(corpo)});
}

test("reentrega simultânea, reserva expirada e falha após gravar o pedido", {
  skip: !process.env.DATABASE_URL ? "Use o Compose para exercitar o PostgreSQL" : false
}, async () => {
  const admin=new pg.Client({connectionString:process.env.DATABASE_URL});
  const nome="teste_"+randomUUID().replaceAll("-","");
  const destino=new URL(process.env.DATABASE_URL);
  destino.pathname="/"+nome;
  const teste=new pg.Client({connectionString:destino.href});
  const filhos=[];
  await admin.connect();
  await admin.query("CREATE DATABASE "+nome);
  try {
    await teste.connect();
    const portaERP=await portaLivre();
    const erp="http://127.0.0.1:"+portaERP;
    const ambiente={...process.env,DATABASE_URL:destino.href,ERP_URL:erp};
    filhos.push(spawn(process.execPath,["servicos/erp/server.js"],{env:{...ambiente,PORT:String(portaERP)}}));
    await garantirSaude(erp);
    const portaAPI=await portaLivre();
    const integrador="http://127.0.0.1:"+portaAPI;
    filhos.push(spawn(process.execPath,["servicos/integrador/server.js"],{env:{...ambiente,PORT:String(portaAPI)}}));
    await garantirSaude(integrador);
    const venda=JSON.parse(await readFile("dados/exemplo/venda-100.json","utf8"));
    const respostas=await Promise.all([post(integrador+"/eventos",venda),post(integrador+"/eventos",venda)]);
    assert.deepEqual(respostas.map(r=>r.status),[200,200]);
    assert.equal((await post(integrador+"/eventos",{...venda,venda:"CONFLITO"})).status,409);
    const reserva1=await (await post(integrador+"/reservar",{})).json();
    const entrega1=await (await post(integrador+"/entregar",reserva1)).json();
    assert.equal(entrega1.pedido,"VEN-100");
    // A entrega chegou ao ERP, mas a confirmação da primeira reserva se perdeu.
    await teste.query("UPDATE inbox.eventos SET disponivel=now()-interval '1 second' WHERE id=$1",[venda.id]);
    const reserva2=await (await post(integrador+"/reservar",{})).json();
    assert.notEqual(reserva2.reserva,reserva1.reserva);
    assert.equal((await (await post(integrador+"/confirmar",entrega1)).json()).reserva_expirada,true);
    const entrega2=await (await post(integrador+"/entregar",reserva2)).json();
    assert.equal((await (await post(integrador+"/confirmar",entrega2)).json()).estado,"concluido");
    assert.equal((await (await fetch(erp+"/pedidos")).json()).length,1);
  } finally {
    for(const filho of filhos){
      if(filho.exitCode===null && filho.signalCode===null){
        const encerrado=once(filho,"exit");filho.kill();await encerrado;
      }
    }
    await teste.end();
    await admin.query("DROP DATABASE "+nome);
    await admin.end();
  }
});
