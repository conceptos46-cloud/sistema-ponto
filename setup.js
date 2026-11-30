const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function setupDatabase() {
  try {
    console.log('🔄 Atualizando estrutura do banco Neon para RH Avançado...');

    // 1. Tabela Empresas
    await sql`
      CREATE TABLE IF NOT EXISTS empresas (
        id SERIAL PRIMARY KEY,
        razao_social VARCHAR(255) NOT NULL DEFAULT 'Minha Empresa Ltda',
        cnpj VARCHAR(18) UNIQUE NOT NULL DEFAULT '00.000.000/0001-00',
        logo_base64 TEXT,
        endereco TEXT,
        cidade VARCHAR(100),
        uf VARCHAR(2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 2. Tabela Colaboradores (Com Ficha de Registro Completa)
    await sql`
      CREATE TABLE IF NOT EXISTS colaboradores (
        id SERIAL PRIMARY KEY,
        empresa_id INT DEFAULT 1,
        nome VARCHAR(255) NOT NULL,
        cpf VARCHAR(14) UNIQUE NOT NULL,
        rg VARCHAR(20),
        pis_ctps VARCHAR(20),
        data_nascimento DATE,
        estado_civil VARCHAR(50),
        endereco TEXT,
        cidade VARCHAR(100),
        uf VARCHAR(2),
        cep VARCHAR(10),
        cargo VARCHAR(100) DEFAULT 'Colaborador',
        salario NUMERIC(10,2) DEFAULT 0.00,
        data_admissao DATE DEFAULT CURRENT_DATE,
        senha VARCHAR(255) DEFAULT '123456',
        email VARCHAR(255),
        status VARCHAR(20) DEFAULT 'ATIVO',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // Garante colunas faltantes se a tabela já existir
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS rg VARCHAR(20);`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS pis_ctps VARCHAR(20);`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS data_nascimento DATE;`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS estado_civil VARCHAR(50);`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS endereco TEXT;`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS cidade VARCHAR(100);`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS uf VARCHAR(2);`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS cep VARCHAR(10);`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS salario NUMERIC(10,2) DEFAULT 0.00;`; } catch(e){}
    try { await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS data_admissao DATE DEFAULT CURRENT_DATE;`; } catch(e){}

    // 3. Tabela Administradores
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

    // 4. Tabela Marcacoes Ponto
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

    // 5. Tabela Atestados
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

    // 6. Tabela Documentos do Colaborador (GED / Contratos)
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

    // 7. Tabela Ficha de EPI (NR-6)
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

    // 8. Tabela Recibos de Pagamento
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

    console.log('✅ Banco de dados Neon estruturado para RH Completo, GED e Fichas MTE/EPI!');
  } catch (err) {
    console.error('❌ Erro no setup:', err);
  }
}

setupDatabase();
