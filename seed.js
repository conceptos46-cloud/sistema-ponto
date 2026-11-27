const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function seed() {
  try {
    console.log('Cadastrando empresa e colaborador de teste...');

    const empresa = await sql`
      INSERT INTO empresas (razao_social, cnpj)
      VALUES ('Empresa Demonstração Ltda', '12.345.678/0001-90')
      ON CONFLICT (cnpj) DO UPDATE SET razao_social = EXCLUDED.razao_social
      RETURNING id, razao_social, cnpj;
    `;

    const empresaId = empresa.id;

    const colaborador = await sql`
      INSERT INTO colaboradores (empresa_id, nome, cpf, email)
      VALUES (${empresaId}, 'João da Silva', '12345678900', 'joao.silva@exemplo.com')
      ON CONFLICT (cpf) DO UPDATE SET nome = EXCLUDED.nome
      RETURNING id, nome, cpf;
    `;

    console.log('✅ Dados de teste cadastrados com sucesso!');
    console.log('🏢 Empresa:', empresa.razao_social);
    console.log('👤 Colaborador:', colaborador.nome, '| CPF:', colaborador.cpf);
  } catch (err) {
    console.error('❌ Erro no cadastro de teste:', err);
  }
}

seed();
