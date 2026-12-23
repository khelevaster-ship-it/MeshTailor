s=open('/tmp/ppl/page.py').read()
s=s.replace('"The villagers"','"The villagers at rest"').replace("Eight walks of life in six climates. Forty-eight people, no two alike.","Stone Age clothes, shoes and gear: eight walks of life in six climates, forty-eight people.")
exec(compile(s,'page','exec'))
