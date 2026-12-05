-- Catálogo inicial de produtos (sem preço: o valor é lançado em cada venda).
-- Pode ser executado mais de uma vez.
insert into app.produtos (nome, categoria, ajustavel, ordem) values
  ('Camisa social com elastano',          'Camisas',     false, 10),
  ('Camisa de algodão',                   'Camisas',     false, 20),
  ('Camiseta básica',                     'Camisetas',   false, 30),
  ('Camiseta básica Crocker',             'Camisetas',   false, 40),
  ('Camiseta algodão indiano (nova coleção)', 'Camisetas', false, 50),
  ('Conjunto',                            'Conjuntos',   false, 60),
  ('Vinha',                               'Marcas',      false, 70),
  ('Ralph Lauren',                        'Marcas',      false, 80),
  ('Terno',                               'Alfaiataria', true,  90),
  ('Calça social',                        'Alfaiataria', true, 100),
  ('Paletó / Blazer',                     'Alfaiataria', true, 110),
  ('Acessório (gravata, cinto, meia...)', 'Acessórios',  false, 120)
on conflict do nothing;
