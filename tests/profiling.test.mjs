// Shared convention with CORRECTNESS-001: Node built-in test runner, no dependencies.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const core=read('src/profiling.js'),html=read('plasma-chamber-webgpu.html'),panel=read('src/profile-panel.js');
const suite=new Function(read('tests/profiling-fixtures.js')+'\nreturn profileFixtureSuite;')();
suite(core,html,panel,test,assert);
