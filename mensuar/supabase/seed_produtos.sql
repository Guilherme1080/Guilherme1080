-- Catálogo inicial de produtos. O preço de tabela, o preço mínimo e as promoções
-- são cadastrados em Mais › Produtos. Pode ser executado mais de uma vez.
insert into app.produtos (nome, categoria, ajustavel, ordem, promo_leve, promo_pague) values
  ('Camisa social com elastano',          'Camisas',     false, 10, null, null),
  ('Camisa de algodão',                   'Camisas',     false, 20, null, null),
  ('Camisa Off Lauren',                   'Camisas',     false, 25, 4, 3),   -- leve 4, pague 3
  ('Camiseta básica',                     'Camisetas',   false, 30, null, null),
  ('Camiseta básica Crocker',             'Camisetas',   false, 40, null, null),
  ('Camiseta algodão indiano (nova coleção)', 'Camisetas', false, 50, null, null),
  ('Conjunto',                            'Conjuntos',   false, 60, null, null),
  ('Terno',                               'Alfaiataria', true,  90, null, null),
  ('Calça social',                        'Alfaiataria', true, 100, null, null),
  ('Paletó / Blazer',                     'Alfaiataria', true, 110, null, null),
  ('Sapatenis',                           'Calçados',    false, 115, null, null),
  ('Acessório (gravata, cinto, meia...)', 'Acessórios',  false, 120, null, null)
on conflict do nothing;
