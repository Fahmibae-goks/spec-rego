// Stage-order review of the recursion stage (L033-recursion): OPA compiles the modules
// whole before the query, and checks recursion before types, so a type error the core's
// modules or functions stage reports on face evidence, and a declaration or assign error
// of the query alone, must not pre-empt a recursive rule. The module errors OPA does
// report first -- declarations, rule conflicts, undefined functions and arity in the
// modules -- are re-checked module-only before the cycle is reported; where there is no
// cycle the original refusal stands for the later reviews to judge.

import { walk } from '../../core/ast-walk.js';
import { CODES } from '../../core/errors.js';
import { stageOf } from '../../core/registry.js';

// The declaration and assign refusals a query alone can earn, which OPA reports only
// after the modules compile whole.
const DECLARATION = new RegExp('^(var .+ (declared|assigned|referenced)|arg .+ redeclared'
  + '|declared var .+ unused|cannot assign|called function .+ shadowed)');

// A bad assign target in a module is the assign leaf's refusal, which OPA reports in its
// local-variable rewrite, before recursion; the declarations stage does not name it.
function hasBadAssignTarget(modules) {
  let bad = false;
  const visit = (node) => {
    if (node.kind === 'Call' && node.target?.name === 'assign'
      && ['Call', 'Scalar', 'Ref'].includes(node.args[0]?.kind)) bad = true;
  };
  for (const mod of modules) walk(mod.rules, visit);
  return bad;
}

/** The onStageError review: supersede the core's short-cycle refusal, and report a cycle
 * ahead of the refusals OPA reports after recursion. */
export function recursionReview(checkRecursion, snapshot) {
  return (stage, error, program) => {
    if (stage === 'modules' && error?.code === CODES.recursion) return true;
    if (program?.tree === null || program?.tree === undefined) return false;
    if (!Array.isArray(program.modules) || program.modules.length === 0) return false;
    const typeRefusal = (stage === 'modules' || stage === 'functions')
      && error?.code === CODES.type;
    const queryRefusal = ['modules', 'declarations', 'locals'].includes(stage)
      && error?.code === CODES.compile
      && DECLARATION.test(error.message);
    if (!typeRefusal && !queryRefusal) return false;
    if (hasBadAssignTarget(program.modules)) return false;
    const moduleOnly = { ...program, query: [] };
    stageOf('declarations')?.(moduleOnly);
    stageOf('conflicts')?.(program);
    stageOf('functions')?.(moduleOnly);
    snapshot(program);
    stageOf('safety')?.(moduleOnly);
    checkRecursion(program);
    return false;
  };
}
