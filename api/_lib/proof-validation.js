function isByteArray32(value) {
  return Array.isArray(value) && value.length === 32 && value.every((item) => Number.isInteger(item) && item >= 0 && item <= 255);
}

function proofNodesValid(nodes) {
  if (!Array.isArray(nodes)) return false;
  return nodes.every((node) => node && isByteArray32(node.hash) && typeof node.isRightSibling === "boolean");
}

function proofRoot(proof) {
  return (
    proof?.summary?.updateSubTreeRoot ||
    proof?.summary?.oddsSubTreeRoot ||
    proof?.summary?.eventStatsSubTreeRoot ||
    proof?.eventStatRoot ||
    null
  );
}

function validateProofPayload(type, proof) {
  const root = proofRoot(proof);
  const subTreeProof = proof?.subTreeProof || [];
  const mainTreeProof = proof?.mainTreeProof || [];
  const statProof = proof?.statProof || [];
  const hasPayload =
    Boolean(proof?.snapshot) ||
    Boolean(proof?.odds) ||
    Boolean(proof?.eventStatRoot) ||
    Boolean(proof?.summary);

  const rootValid = isByteArray32(root);
  const subTreeValid = proofNodesValid(subTreeProof);
  const mainTreeValid = proofNodesValid(mainTreeProof);
  const statProofValid = statProof.length ? proofNodesValid(statProof) : true;
  const shapeValid = hasPayload && rootValid && subTreeValid && mainTreeValid && statProofValid;

  return {
    type,
    payloadComplete: hasPayload,
    rootValid,
    merklePathShapeValid: shapeValid,
    subTreeProofNodes: subTreeProof.length,
    mainTreeProofNodes: mainTreeProof.length,
    statProofNodes: statProof.length,
    onChainRootComparison: "not_performed",
    onChainNote: "TxLINE proof payload is present and structurally checked. Full on-chain comparison needs the live Solana root account or TxLINE program simulation inputs.",
  };
}

module.exports = {
  isByteArray32,
  validateProofPayload,
};
