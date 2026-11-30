const { neon } = require('@neondatabase/serverless');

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
      const { cpf } = req.query;
      if (!cpf) return res.status(400).json({ error: 'CPF é obrigatório.' });

      const cpfLimpo = cpf.replace(/\D/g, '');

      const colaboradores = await sql`
        SELECT c.id, c.nome, c.cpf, e.razao_social, e.cnpj 
        FROM colaboradores c
        LEFT JOIN empresas e ON e.id = c.empresa_id
        WHERE c.cpf = ${cpfLimpo};
      `;

      if (colaboradores.length === 0) {
        return res.status(404).json({ error: 'Colaborador não encontrado com o CPF informado.' });
      }

      const colaborador = colaboradores[0];

      const marcacoes = await sql`
        SELECT id, tipo, data_hora, ip_origem
        FROM marcacoes_ponto
        WHERE colaborador_id = ${colaborador.id}
          AND data_hora::date = CURRENT_DATE
        ORDER BY data_hora DESC;
      `;

      return res.status(200).json({ colaborador, marcacoes });
    }

    if (req.method === 'POST') {
      const { cpf, tipo, colaborador_id } = req.body || {};
      if ((!cpf && !colaborador_id) || !tipo) {
        return res.status(400).json({ error: 'CPF/ID e tipo de marcação são obrigatórios.' });
      }

      let colabObj = null;
      let colabId = colaborador_id;

      if (cpf) {
        const cpfLimpo = cpf.replace(/\D/g, '');
        const colaboradores = await sql`
          SELECT c.id, c.nome, c.cpf, e.razao_social, e.cnpj 
          FROM colaboradores c
          LEFT JOIN empresas e ON e.id = c.empresa_id
          WHERE c.cpf = ${cpfLimpo};
        `;

        if (colaboradores.length === 0) {
          return res.status(404).json({ error: 'Colaborador não cadastrado.' });
        }
        colabObj = colaboradores[0];
        colabId = colabObj.id;
      } else {
        const colaboradores = await sql`
          SELECT c.id, c.nome, c.cpf, e.razao_social, e.cnpj 
          FROM colaboradores c
          LEFT JOIN empresas e ON e.id = c.empresa_id
          WHERE c.id = ${colabId};
        `;
        if (colaboradores.length > 0) colabObj = colaboradores[0];
      }

      const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';

      const novaMarcacao = await sql`
        INSERT INTO marcacoes_ponto (colaborador_id, tipo, ip_origem)
        VALUES (${colabId}, ${tipo}, ${clientIp})
        RETURNING id, data_hora, tipo, ip_origem;
      `;

      return res.status(201).json({
        message: 'Marcação registrada com sucesso!',
        colaborador: colabObj,
        marcacao: novaMarcacao[0]
      });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (error) {
    console.error('Erro na API de ponto:', error);
    return res.status(500).json({ error: 'Erro interno ao processar o ponto: ' + error.message });
  }
};
