const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function runMigration() {
  try {
    console.log('🔄 Adicionando colunas faltantes na tabela colaboradores no Neon...');

    // Adicionar colunas caso a tabela já exista sem elas
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS cargo VARCHAR(100) DEFAULT 'Colaborador';`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS senha VARCHAR(255) DEFAULT '123456';`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS email VARCHAR(255);`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS empresa_id INT DEFAULT 1;`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'ATIVO';`;

    // Adicionar coluna de logo na tabela de empresas
    await sql`ALTER TABLE empresas ADD COLUMN IF NOT EXISTS logo_base64 TEXT;`;

    console.log('✅ Sucesso! A coluna "cargo" e as demais colunas foram criadas na tabela "colaboradores".');
  } catch (err) {
    console.error('❌ Erro ao alterar tabela:', err);
  }
}

runMigration();
