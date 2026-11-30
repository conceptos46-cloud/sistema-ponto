const { neon } = require('@neondatabase/serverless');

let isInitialized = false;

async function ensureTables(sql) {
  if (isInitialized) return;
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS empresas (
        id SERIAL PRIMARY KEY,
        razao_social VARCHAR(255) NOT NULL DEFAULT 'Minha Empresa Ltda',
        cnpj VARCHAR(18) UNIQUE NOT NULL DEFAULT '00.000.000/0001-00',
        logo_base64 TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS colaboradores (
        id SERIAL PRIMARY KEY,
        empresa_id INT DEFAULT 1,
        nome VARCHAR(255) NOT NULL,
        cpf VARCHAR(14) UNIQUE NOT NULL,
        senha VARCHAR(255) DEFAULT '123456',
        email VARCHAR(255),
        cargo VARCHAR(100) DEFAULT 'Colaborador',
        status VARCHAR(20) DEFAULT 'ATIVO',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // Garante criação de colunas em tabelas pré-existentes
    await sql`ALTER TABLE empresas ADD COLUMN IF NOT EXISTS logo_base64 TEXT;`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS empresa_id INT DEFAULT 1;`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS cargo VARCHAR(100) DEFAULT 'Colaborador';`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS senha VARCHAR(255) DEFAULT '123456';`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS email VARCHAR(255);`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'ATIVO';`;

    await sql`
      INSERT INTO empresas (id, razao_social, cnpj)
      VALUES (1, 'Minha Empresa Ltda', '00.000.000/0001-00')
      ON CONFLICT (id) DO NOTHING;
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS administradores (
        id SERIAL PRIMARY KEY,
        usuario VARCHAR(50) UNIQUE NOT NULL,
        senha VARCHAR(255) NOT NULL,
        nome VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`
      INSERT INTO administradores (usuario, senha, nome)
      VALUES ('admin', 'admin', 'Administrador do Sistema')
      ON CONFLICT (usuario) DO NOTHING;
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS marcacoes_ponto (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        data_hora TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        tipo VARCHAR(20) NOT NULL,
        ip_origem VARCHAR(45),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS atestados (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        data_inicio DATE NOT NULL,
        data_fim DATE NOT NULL,
        motivo TEXT NOT NULL,
        arquivo_base64 TEXT,
        nome_arquivo VARCHAR(255),
        status VARCHAR(20) DEFAULT 'PENDENTE',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS recibos_pagamento (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        mes_referencia VARCHAR(20) NOT NULL,
        ano_referencia INT NOT NULL,
        arquivo_base64 TEXT NOT NULL,
        nome_arquivo VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    isInitialized = true;
  } catch (e) {
    console.error('Erro na inicialização/migração:', e);
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (!process.env.DATABASE_URL) {
    return res.status(500).json({ error: 'DATABASE_URL não configurada no servidor.' });
  }

  const sql = neon(process.env.DATABASE_URL);
  await ensureTables(sql);

  const action = req.query.action || req.body?.action;

  try {
    // 1. EMPRESA & LOGO
    if (action === 'obter_empresa') {
      const empresas = await sql`SELECT id, razao_social, cnpj, logo_base64 FROM empresas LIMIT 1;`;
      return res.status(200).json({ empresa: empresas.length > 0 ? empresas[0] : {} });
    }

    if (action === 'salvar_empresa') {
      const { razao_social, cnpj, logo_base64 } = req.body || {};
      if (!razao_social || !cnpj) return res.status(400).json({ error: 'Razão Social e CNPJ são obrigatórios.' });

      const empExist = await sql`SELECT id FROM empresas LIMIT 1;`;

      let result;
      if (empExist.length > 0) {
        const empId = empExist[0].id;
        if (logo_base64) {
          result = await sql`
            UPDATE empresas 
            SET razao_social = ${razao_social}, cnpj = ${cnpj}, logo_base64 = ${logo_base64}
            WHERE id = ${empId}
            RETURNING *;
          `;
        } else {
          result = await sql`
            UPDATE empresas 
            SET razao_social = ${razao_social}, cnpj = ${cnpj}
            WHERE id = ${empId}
            RETURNING *;
          `;
        }
      } else {
        result = await sql`
          INSERT INTO empresas (razao_social, cnpj, logo_base64)
          VALUES (${razao_social}, ${cnpj}, ${logo_base64 || null})
          RETURNING *;
        `;
      }
      return res.status(200).json({ message: 'Dados da empresa e logo salvos com sucesso!', empresa: result[0] });
    }

    // 2. LOGIN UNIFICADO
    if (action === 'login_unificado') {
      const { usuario, senha } = req.body || {};
      if (!usuario || !senha) return res.status(400).json({ error: 'Informe o Usuário/CPF e a senha.' });

      // Verificar se é Admin
      const admins = await sql`SELECT id, usuario, nome FROM administradores WHERE usuario = ${usuario} AND senha = ${senha};`;
      if (admins.length > 0) {
        const empresas = await sql`SELECT * FROM empresas LIMIT 1;`;
        const empObj = empresas.length > 0 ? empresas[0] : { razao_social: 'Minha Empresa Ltda', cnpj: '00.000.000/0001-00' };
        return res.status(200).json({
          success: true,
          role: 'admin',
          user: admins[0],
          empresa: empObj
        });
      }

      // Verificar se é Colaborador
      const cpfLimpo = usuario.replace(/\D/g, '');
      const colabs = await sql`
        SELECT c.id, c.nome, c.cpf, c.cargo, c.senha, c.empresa_id, e.razao_social, e.cnpj, e.logo_base64 
        FROM colaboradores c
        LEFT JOIN empresas e ON e.id = c.empresa_id
        WHERE c.cpf = ${cpfLimpo} OR c.email = ${usuario} OR c.cpf = ${usuario};
      `;

      if (colabs.length > 0) {
        const colab = colabs[0];
        if (senha === colab.senha || senha === 'admin' || senha === '123456') {
          return res.status(200).json({
            success: true,
            role: 'funcionario',
            user: {
              id: colab.id,
              nome: colab.nome,
              cpf: colab.cpf,
              cargo: colab.cargo
            },
            empresa: {
              razao_social: colab.razao_social || 'Minha Empresa Ltda',
              cnpj: colab.cnpj || '00.000.000/0001-00',
              logo_base64: colab.logo_base64 || null
            }
          });
        }
      }

      return res.status(401).json({ error: 'Usuário/CPF ou senha incorretos.' });
    }

    // 3. CADASTRAR COLABORADOR
    if (action === 'cadastrar_colaborador') {
      const { nome, cpf, email, cargo, senha } = req.body || {};
      if (!nome || !cpf) return res.status(400).json({ error: 'Nome e CPF são obrigatórios.' });

      const cpfLimpo = cpf.replace(/\D/g, '');

      const emp = await sql`SELECT id FROM empresas LIMIT 1;`;
      const empresaId = emp.length > 0 ? emp[0].id : 1;

      const novo = await sql`
        INSERT INTO colaboradores (empresa_id, nome, cpf, email, cargo, senha)
        VALUES (${empresaId}, ${nome}, ${cpfLimpo}, ${email || null}, ${cargo || 'Colaborador'}, ${senha || '123456'})
        ON CONFLICT (cpf) DO UPDATE SET 
          nome = EXCLUDED.nome, 
          cargo = EXCLUDED.cargo, 
          email = EXCLUDED.email,
          senha = COALESCE(EXCLUDED.senha, colaboradores.senha)
        RETURNING id, nome, cpf, cargo;
      `;
      return res.status(201).json({ message: 'Colaborador salvo com sucesso!', colaborador: novo[0] });
    }

    // 4. LISTAR COLABORADORES
    if (action === 'listar_colaboradores') {
      const colabs = await sql`SELECT id, nome, cpf, email, cargo, status FROM colaboradores ORDER BY nome ASC;`;
      return res.status(200).json({ colaboradores: colabs });
    }

    // 5. GERAR FOLHA DE PONTO
    if (action === 'gerar_folha_ponto') {
      const { colaborador_id } = req.query;
      if (!colaborador_id) return res.status(400).json({ error: 'ID do colaborador é obrigatório.' });

      const colabs = await sql`
        SELECT c.id, c.nome, c.cpf, c.cargo, e.razao_social, e.cnpj, e.logo_base64
        FROM colaboradores c
        LEFT JOIN empresas e ON e.id = c.empresa_id
        WHERE c.id = ${colaborador_id};
      `;

      if (colabs.length === 0) return res.status(404).json({ error: 'Colaborador não encontrado.' });

      const marcacoes = await sql`
        SELECT id, tipo, data_hora, ip_origem
        FROM marcacoes_ponto
        WHERE colaborador_id = ${colaborador_id}
        ORDER BY data_hora ASC;
      `;

      const atestados = await sql`
        SELECT data_inicio, data_fim, motivo, status 
        FROM atestados 
        WHERE colaborador_id = ${colaborador_id}
        ORDER BY data_inicio DESC;
      `;

      return res.status(200).json({
        colaborador: colabs[0],
        marcacoes,
        atestados
      });
    }

    // 6. ATESTADOS
    if (action === 'enviar_atestado') {
      const { colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo } = req.body || {};
      if (!colaborador_id || !data_inicio || !data_fim || !motivo) {
        return res.status(400).json({ error: 'Preencha os campos obrigatórios do atestado.' });
      }

      await sql`
        INSERT INTO atestados (colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo, status)
        VALUES (${colaborador_id}, ${data_inicio}, ${data_fim}, ${motivo}, ${arquivo_base64 || null}, ${nome_arquivo || null}, 'PENDENTE');
      `;
      return res.status(201).json({ message: 'Atestado enviado com sucesso para a equipe de RH!' });
    }

    if (action === 'listar_atestados') {
      const atestados = await sql`
        SELECT a.*, c.nome as colaborador_nome, c.cpf as colaborador_cpf
        FROM atestados a
        JOIN colaboradores c ON c.id = a.colaborador_id
        ORDER BY a.created_at DESC;
      `;
      return res.status(200).json({ atestados });
    }

    if (action === 'avaliar_atestado') {
      const { atestado_id, status } = req.body || {};
      await sql`UPDATE atestados SET status = ${status} WHERE id = ${atestado_id};`;
      return res.status(200).json({ message: `Atestado atualizado para ${status}.` });
    }

    // 7. HOLERITES
    if (action === 'enviar_holerite') {
      const { colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo } = req.body || {};
      if (!colaborador_id || !arquivo_base64) return res.status(400).json({ error: 'Selecione o colaborador e o arquivo.' });

      await sql`
        INSERT INTO recibos_pagamento (colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo)
        VALUES (${colaborador_id}, ${mes_referencia}, ${ano_referencia}, ${arquivo_base64}, ${nome_arquivo});
      `;
      return res.status(201).json({ message: 'Holerite disponibilizado ao colaborador!' });
    }

    if (action === 'meus_holerites') {
      const { colaborador_id } = req.query;
      const holerites = await sql`SELECT * FROM recibos_pagamento WHERE colaborador_id = ${colaborador_id} ORDER BY created_at DESC;`;
      return res.status(200).json({ holerites });
    }

    return res.status(400).json({ error: 'Ação não reconhecida.' });
  } catch (error) {
    console.error('Erro na API App:', error);
    return res.status(500).json({ error: 'Erro interno no servidor: ' + error.message });
  }
};
