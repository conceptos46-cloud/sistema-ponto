const { neon } = require('@neondatabase/serverless');

function unwrap(item) {
  if (!item) return null;
  if (Array.isArray(item)) return item.length > 0 ? item[0] : null;
  return item;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (!process.env.DATABASE_URL) {
    return res.status(500).json({ error: 'DATABASE_URL não configurada no servidor.' });
  }

  const sql = neon(process.env.DATABASE_URL);

  try {
    if (req.method === 'GET') {
      const { cpf, colaborador_id } = req.query || {};
      if (!cpf && !colaborador_id) return res.status(400).json({ error: 'CPF ou ID é obrigatório.' });

      let colaboradores;
      if (colaborador_id) {
        colaboradores = await sql`SELECT id, nome, cpf FROM colaboradores WHERE id = ${colaborador_id};`;
      } else {
        const cpfLimpo = cpf.replace(/\D/g, '');
        colaboradores = await sql`SELECT id, nome, cpf FROM colaboradores WHERE (cpf = ${cpfLimpo} AND ${cpfLimpo} != '') OR cpf = ${cpf};`;
      }

      const colab = unwrap(colaboradores);
      if (!colab || !colab.id) {
        return res.status(404).json({ error: 'Colaborador não encontrado.' });
      }

      const marcacoesHoje = await sql`
        SELECT id, tipo, data_hora, ip_origem
        FROM marcacoes_ponto
        WHERE colaborador_id = ${colab.id} 
          AND (data_hora AT TIME ZONE 'America/Sao_Paulo')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
        ORDER BY data_hora ASC;
      `;

      const historicoCompleto = await sql`
        SELECT id, tipo, data_hora, ip_origem
        FROM marcacoes_ponto
        WHERE colaborador_id = ${colab.id}
        ORDER BY data_hora DESC LIMIT 50;
      `;

      return res.status(200).json({ colaborador: colab, marcacoes: marcacoesHoje, historico: historicoCompleto });
    }

    if (req.method === 'POST') {
      const { cpf, tipo, colaborador_id } = req.body || {};
      if ((!cpf && !colaborador_id) || !tipo) {
        return res.status(400).json({ error: 'Identificação do colaborador e tipo de marcação são obrigatórios.' });
      }

      let colabId = colaborador_id;
      if (!colabId && cpf) {
        const cpfLimpo = cpf.replace(/\D/g, '');
        const colabs = await sql`SELECT id FROM colaboradores WHERE (cpf = ${cpfLimpo} AND ${cpfLimpo} != '') OR cpf = ${cpf};`;
        const colabObj = unwrap(colabs);
        if (!colabObj || !colabObj.id) return res.status(404).json({ error: 'Colaborador não cadastrado.' });
        colabId = colabObj.id;
      }

      if (!colabId) {
        return res.status(400).json({ error: 'ID do colaborador inválido ou não fornecido.' });
      }

      const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';

      const nova = await sql`
        INSERT INTO marcacoes_ponto (colaborador_id, tipo, ip_origem)
        VALUES (${colabId}, ${tipo}, ${clientIp})
        RETURNING id, data_hora, tipo, ip_origem;
      `;

      const marcacaoObj = unwrap(nova);
      return res.status(201).json({ message: 'Marcação registrada com sucesso!', marcacao: marcacaoObj });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (error) {
    console.error('Erro na API de ponto:', error);
    return res.status(500).json({ error: 'Erro no ponto: ' + error.message });
  }
};