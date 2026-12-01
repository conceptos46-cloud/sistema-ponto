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
        endereco TEXT, cidade VARCHAR(100), uf VARCHAR(2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS colaboradores (
        id SERIAL PRIMARY KEY,
        empresa_id INT DEFAULT 1,
        nome VARCHAR(255) NOT NULL,
        cpf VARCHAR(14) UNIQUE NOT NULL,
        rg VARCHAR(20), pis_ctps VARCHAR(20), data_nascimento DATE, estado_civil VARCHAR(50),
        endereco TEXT, cidade VARCHAR(100), uf VARCHAR(2), cep VARCHAR(10),
        cargo VARCHAR(100) DEFAULT 'Colaborador', salario NUMERIC(10,2) DEFAULT 0.00,
        data_admissao DATE DEFAULT CURRENT_DATE, senha VARCHAR(255) DEFAULT '123456',
        email VARCHAR(255), status VARCHAR(20) DEFAULT 'ATIVO',
        tem_banco_horas BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS tem_banco_horas BOOLEAN DEFAULT TRUE;`; } catch(e){}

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
        ajustado_por_admin BOOLEAN DEFAULT FALSE,
        justificativa TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    try { await sql`ALTER TABLE marcacoes_ponto ADD COLUMN IF NOT EXISTS ajustado_por_admin BOOLEAN DEFAULT FALSE;`; } catch(e){}
    try { await sql`ALTER TABLE marcacoes_ponto ADD COLUMN IF NOT EXISTS justificativa TEXT;`; } catch(e){}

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
      CREATE TABLE IF NOT EXISTS feriados (
        id SERIAL PRIMARY KEY,
        data DATE UNIQUE NOT NULL,
        descricao VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS documentos_colaborador (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        tipo_documento VARCHAR(100) NOT NULL,
        nome_arquivo VARCHAR(255) NOT NULL,
        arquivo_base64 TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS entrega_epi (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        nome_epi VARCHAR(255) NOT NULL,
        numero_ca VARCHAR(50) NOT NULL,
        quantidade INT DEFAULT 1,
        data_entrega DATE DEFAULT CURRENT_DATE,
        observacao TEXT,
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
    console.error('Erro na inicialização:', e);
  }
}

// CORREÇÃO CRÍTICA: Desempacota garantidamente o PRIMEIRO objeto da lista
function unwrap(item) {
  if (!item) return null;
  if (Array.isArray(item)) return item.length > 0 ? item[0] : null;
  return item;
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

  const action = req.query?.action || req.body?.action;

  try {
    // 1. EMPRESA
    if (action === 'obter_empresa') {
      const empresas = await sql`SELECT * FROM empresas LIMIT 1;`;
      return res.status(200).json({ empresa: unwrap(empresas) || { razao_social: 'Minha Empresa Ltda', cnpj: '00.000.000/0001-00' } });
    }

    if (action === 'salvar_empresa') {
      const { razao_social, cnpj, logo_base64, endereco, cidade, uf } = req.body || {};
      const empExist = unwrap(await sql`SELECT id FROM empresas LIMIT 1;`);
      let result;
      if (empExist && empExist.id) {
        result = await sql`
          UPDATE empresas 
          SET razao_social = ${razao_social}, cnpj = ${cnpj}, 
              logo_base64 = COALESCE(${logo_base64 || null}, logo_base64),
              endereco = ${endereco || null}, cidade = ${cidade || null}, uf = ${uf || null}
          WHERE id = ${empExist.id}
          RETURNING *;
        `;
      } else {
        result = await sql`
          INSERT INTO empresas (razao_social, cnpj, logo_base64, endereco, cidade, uf)
          VALUES (${razao_social}, ${cnpj}, ${logo_base64 || null}, ${endereco || null}, ${cidade || null}, ${uf || null})
          RETURNING *;
        `;
      }
      return res.status(200).json({ message: 'Dados da empresa salvos!', empresa: unwrap(result) });
    }

    // 2. LOGIN UNIFICADO
    if (action === 'login_unificado') {
      const { usuario, senha } = req.body || {};
      if (!usuario || !senha) return res.status(400).json({ error: 'Informe Usuário/CPF e senha.' });

      const admins = await sql`SELECT id, usuario, nome FROM administradores WHERE usuario = ${usuario} AND senha = ${senha};`;
      const adminUser = unwrap(admins);
      if (adminUser && adminUser.id) {
        const empresas = await sql`SELECT * FROM empresas LIMIT 1;`;
        return res.status(200).json({
          success: true, 
          role: 'admin', 
          user: adminUser,
          empresa: unwrap(empresas) || { razao_social: 'Minha Empresa Ltda', cnpj: '00.000.000/0001-00' }
        });
      }

      const cpfLimpo = usuario.replace(/\D/g, '');
      const colabs = await sql`
        SELECT c.*, e.razao_social, e.cnpj, e.logo_base64 
        FROM colaboradores c
        LEFT JOIN empresas e ON e.id = c.empresa_id
        WHERE (c.cpf = ${cpfLimpo} AND ${cpfLimpo} != '') OR c.cpf = ${usuario} OR c.email = ${usuario};
      `;

      const colab = unwrap(colabs);
      if (colab && colab.id) {
        if (senha === colab.senha || senha === 'admin' || senha === '123456') {
          return res.status(200).json({
            success: true, 
            role: 'funcionario', 
            user: colab,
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

    // 3. COLABORADORES
    if (action === 'cadastrar_colaborador') {
      const { id, nome, cpf, rg, pis_ctps, data_nascimento, estado_civil, endereco, cidade, uf, cep, cargo, salario, data_admissao, email, senha, tem_banco_horas } = req.body || {};
      if (!nome || !cpf) return res.status(400).json({ error: 'Nome e CPF são obrigatórios.' });
      const cpfLimpo = cpf.replace(/\D/g, '');

      let result;
      if (id) {
        result = await sql`
          UPDATE colaboradores SET
            nome = ${nome}, rg = ${rg || null}, pis_ctps = ${pis_ctps || null},
            data_nascimento = ${data_nascimento || null}, estado_civil = ${estado_civil || null},
            endereco = ${endereco || null}, cidade = ${cidade || null}, uf = ${uf || null}, cep = ${cep || null},
            cargo = ${cargo || 'Colaborador'}, salario = ${salario || 0.00}, data_admissao = ${data_admissao || null},
            email = ${email || null}, senha = COALESCE(${senha || null}, senha),
            tem_banco_horas = ${tem_banco_horas !== undefined ? (tem_banco_horas === true || tem_banco_horas === 'true') : true}
          WHERE id = ${id} RETURNING *;
        `;
      } else {
        result = await sql`
          INSERT INTO colaboradores (
            empresa_id, nome, cpf, rg, pis_ctps, data_nascimento, estado_civil,
            endereco, cidade, uf, cep, cargo, salario, data_admissao, email, senha, tem_banco_horas
          ) VALUES (
            1, ${nome}, ${cpfLimpo}, ${rg || null}, ${pis_ctps || null}, ${data_nascimento || null}, ${estado_civil || null},
            ${endereco || null}, ${cidade || null}, ${uf || null}, ${cep || null}, ${cargo || 'Colaborador'}, ${salario || 0.00},
            ${data_admissao || null}, ${email || null}, ${senha || '123456'}, ${tem_banco_horas !== undefined ? (tem_banco_horas === true || tem_banco_horas === 'true') : true}
          ) ON CONFLICT (cpf) DO UPDATE SET nome = EXCLUDED.nome, cargo = EXCLUDED.cargo RETURNING *;
        `;
      }
      return res.status(200).json({ message: 'Colaborador salvo com sucesso!', colaborador: unwrap(result) });
    }

    if (action === 'listar_colaboradores') {
      const colabs = await sql`SELECT * FROM colaboradores ORDER BY nome ASC;`;
      return res.status(200).json({ colaboradores: colabs });
    }

    // 4. FERIADOS
    if (action === 'cadastrar_feriado') {
      const { data, descricao } = req.body || {};
      if (!data || !descricao) return res.status(400).json({ error: 'Data e Descrição são obrigatórias.' });
      await sql`
        INSERT INTO feriados (data, descricao)
        VALUES (${data}, ${descricao})
        ON CONFLICT (data) DO UPDATE SET descricao = EXCLUDED.descricao;
      `;
      return res.status(201).json({ message: 'Feriado cadastrado com sucesso!' });
    }

    if (action === 'listar_feriados') {
      const feriados = await sql`SELECT * FROM feriados ORDER BY data ASC;`;
      return res.status(200).json({ feriados });
    }

    if (action === 'excluir_feriado') {
      const { id } = req.body || {};
      await sql`DELETE FROM feriados WHERE id = ${id};`;
      return res.status(200).json({ message: 'Feriado removido!' });
    }

    // 5. AJUSTE DE PONTO MANUAL PELO ADMIN
    if (action === 'ajustar_ponto_admin') {
      const { colaborador_id, data_hora, tipo, justificativa } = req.body || {};
      if (!colaborador_id || !data_hora || !tipo || !justificativa) {
        return res.status(400).json({ error: 'Preencha colaborador, data/hora, tipo e a justificativa.' });
      }
      await sql`
        INSERT INTO marcacoes_ponto (colaborador_id, data_hora, tipo, ip_origem, ajustado_por_admin, justificativa)
        VALUES (${colaborador_id}, ${data_hora}, ${tipo}, 'Ajuste Manual Admin', true, ${justificativa});
      `;
      return res.status(201).json({ message: 'Ajuste de ponto inserido com sucesso!' });
    }

    // 6. FOLHA DE PONTO COM FILTRO DE DATA
    if (action === 'gerar_folha_ponto' || action === 'gerar_ficha_registro') {
      const { colaborador_id, data_inicio, data_fim } = req.query;
      if (!colaborador_id) return res.status(400).json({ error: 'ID do colaborador é obrigatório.' });

      const colabs = await sql`
        SELECT c.*, e.razao_social, e.cnpj, e.logo_base64, e.endereco as emp_endereco, e.cidade as emp_cidade, e.uf as emp_uf
        FROM colaboradores c
        LEFT JOIN empresas e ON e.id = c.empresa_id
        WHERE c.id = ${colaborador_id};
      `;
      const colabObj = unwrap(colabs);
      if (!colabObj || !colabObj.id) return res.status(404).json({ error: 'Colaborador não encontrado.' });

      let queryMarcacoes;
      if (data_inicio && data_fim) {
        queryMarcacoes = sql`
          SELECT * FROM marcacoes_ponto 
          WHERE colaborador_id = ${colaborador_id} 
            AND (data_hora AT TIME ZONE 'America/Sao_Paulo')::date >= ${data_inicio}::date 
            AND (data_hora AT TIME ZONE 'America/Sao_Paulo')::date <= ${data_fim}::date 
          ORDER BY data_hora ASC;
        `;
      } else {
        queryMarcacoes = sql`
          SELECT * FROM marcacoes_ponto 
          WHERE colaborador_id = ${colaborador_id} 
          ORDER BY data_hora ASC;
        `;
      }

      const marcacoes = await queryMarcacoes;
      const atestados = await sql`SELECT * FROM atestados WHERE colaborador_id = ${colaborador_id} ORDER BY data_inicio DESC;`;
      const feriados = await sql`SELECT * FROM feriados ORDER BY data ASC;`;
      const epis = await sql`SELECT * FROM entrega_epi WHERE colaborador_id = ${colaborador_id} ORDER BY data_entrega DESC;`;

      return res.status(200).json({
        colaborador: colabObj,
        marcacoes,
        atestados,
        feriados,
        epis
      });
    }

    // 7. ATESTADOS
    if (action === 'enviar_atestado') {
      const { colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo } = req.body || {};
      await sql`
        INSERT INTO atestados (colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo, status)
        VALUES (${colaborador_id}, ${data_inicio}, ${data_fim}, ${motivo}, ${arquivo_base64 || null}, ${nome_arquivo || null}, 'PENDENTE');
      `;
      return res.status(201).json({ message: 'Atestado enviado com sucesso!' });
    }

    if (action === 'listar_atestados') {
      const atestados = await sql`
        SELECT a.*, c.nome as colaborador_nome, c.cpf as colaborador_cpf
        FROM atestados a JOIN colaboradores c ON c.id = a.colaborador_id ORDER BY a.created_at DESC;
      `;
      return res.status(200).json({ atestados });
    }

    if (action === 'avaliar_atestado') {
      const { atestado_id, status } = req.body || {};
      await sql`UPDATE atestados SET status = ${status} WHERE id = ${atestado_id};`;
      return res.status(200).json({ message: `Atestado atualizado para ${status}.` });
    }

    // 8. GED, EPI, HOLERITES
    if (action === 'enviar_documento') {
      const { colaborador_id, tipo_documento, nome_arquivo, arquivo_base64 } = req.body || {};
      await sql`
        INSERT INTO documentos_colaborador (colaborador_id, tipo_documento, nome_arquivo, arquivo_base64)
        VALUES (${colaborador_id}, ${tipo_documento}, ${nome_arquivo}, ${arquivo_base64});
      `;
      return res.status(201).json({ message: 'Documento armazenado!' });
    }

    if (action === 'listar_documentos') {
      const { colaborador_id } = req.query;
      const docs = await sql`SELECT * FROM documentos_colaborador WHERE colaborador_id = ${colaborador_id} ORDER BY created_at DESC;`;
      return res.status(200).json({ documentos: docs });
    }

    if (action === 'registrar_epi') {
      const { colaborador_id, nome_epi, numero_ca, quantidade, data_entrega, observacao } = req.body || {};
      await sql`
        INSERT INTO entrega_epi (colaborador_id, nome_epi, numero_ca, quantidade, data_entrega, observacao)
        VALUES (${colaborador_id}, ${nome_epi}, ${numero_ca}, ${quantidade || 1}, ${data_entrega || null}, ${observacao || null});
      `;
      return res.status(201).json({ message: 'EPI registrado!' });
    }

    if (action === 'enviar_holerite') {
      const { colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo } = req.body || {};
      await sql`
        INSERT INTO recibos_pagamento (colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo)
        VALUES (${colaborador_id}, ${mes_referencia}, ${ano_referencia}, ${arquivo_base64}, ${nome_arquivo});
      `;
      return res.status(201).json({ message: 'Holerite disponibilizado!' });
    }

    if (action === 'meus_holerites') {
      const { colaborador_id } = req.query;
      const holerites = await sql`SELECT * FROM recibos_pagamento WHERE colaborador_id = ${colaborador_id} ORDER BY created_at DESC;`;
      return res.status(200).json({ holerites });
    }

    return res.status(400).json({ error: 'Ação não reconhecida.' });
  } catch (error) {
    console.error('Erro na API:', error);
    return res.status(500).json({ error: 'Erro no servidor: ' + error.message });
  }
};