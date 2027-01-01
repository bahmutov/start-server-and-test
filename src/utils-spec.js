'use strict'

/* eslint-env mocha */
const { lazyAss: la } = require('lazy-ass')
const debug = require('debug')('test')

function arrayEq(a, b) {
  return (
    a.length === b.length && a.every((el, index) => el === b[index])
  )
}

describe('utils', () => {
  const utils = require('./utils')

  context('isPackageScriptName', () => {
    const isPackageScriptName = utils.isPackageScriptName

    it('returns true for script names', () => {
      la(isPackageScriptName('start'))
      la(isPackageScriptName('test'))
      la(isPackageScriptName('unit'))
    })

    it('returns false for non scripts', () => {
      la(!isPackageScriptName('does-not-exist'))
    })
  })

  context('crossArguments', () => {
    const crossArguments = utils.crossArguments
    ;['"', "'", '`'].forEach((char) => {
      it(`concatenates arguments if wrapped by ${char}`, () => {
        expect(
          crossArguments([
            'start',
            '8080',
            `${char}test`,
            'argument',
            `--option${char}`,
          ]),
        ).to.deep.equal(['start', '8080', 'test argument --option'])
      })
      it(`ignores end char (${char}) if not at the end of an argument`, () => {
        expect(
          crossArguments([
            'start',
            '8080',
            `${char}test`,
            `argu${char}ment`,
            `--option${char}`,
          ]),
        ).to.deep.equal([
          'start',
          '8080',
          `test argu${char}ment --option`,
        ])
      })
      it(`preserves flags and values within ${char} quotes`, () => {
        const cli = [
          '--expect',
          '403',
          `${char}server`,
          '-abc',
          '--expect',
          '500',
          '--',
          `--proxy-host=localhost${char}`,
          '8080',
          `${char}echo done${char}`,
        ]
        expect(crossArguments(cli)).to.deep.equal([
          'server -abc --expect 500 -- --proxy-host=localhost',
          '8080',
          'echo done',
        ])
        expect(utils.getNamedArguments(cli).expect).to.equal(403)
        expect(utils.getNamedArguments(cli).proxyHost).to.equal(
          undefined,
        )
      })
      it(`handles empty and single-token ${char} quotes`, () => {
        expect(
          crossArguments([`${char}${char}`, `${char}hello${char}`]),
        ).to.deep.equal(['', 'hello'])
      })
      it(`preserves other quotes and empty arguments within ${char} quotes`, () => {
        const inner = char === "'" ? '"' : "'"
        expect(
          crossArguments([
            `${char}command`,
            '--pattern',
            `${inner}two`,
            `words${inner}`,
            '',
            char,
          ]),
        ).to.deep.equal([
          `command --pattern ${inner}two words${inner}  `,
        ])
      })
    })

    it('keeps flags inside a quoted command', () => {
      expect(
        crossArguments([
          'start',
          '8080',
          '"http-server',
          '-c-0',
          '--silent"',
        ]),
      ).to.deep.equal(['start', '8080', 'http-server -c-0 --silent'])
    })

    it(`ignores end chars that are != the startChar of an argument`, () => {
      expect(
        crossArguments([
          'start',
          '8080',
          `"test`,
          `argument'`,
          `--option"`,
        ]),
      ).to.deep.equal(['start', '8080', "test argument' --option"])
    })
  })

  context('getNamedArguments', () => {
    const getNamedArguments = utils.getNamedArguments

    it('reads --expect', () => {
      la(getNamedArguments(['--expect', '403']).expect === 403)
    })

    it('reads --expected as an alias of --expect', () => {
      la(getNamedArguments(['--expected', '403']).expect === 403)
    })

    it('does not leak named arguments into the positional list', () => {
      const cli = ['--expected', '403', 'start', ':9000', 'test']
      la(
        arrayEq(utils.crossArguments(cli), [
          'start',
          ':9000',
          'test',
        ]),
        'named flag and its value should be stripped from positionals',
      )
      const parsed = utils.getArguments(utils.crossArguments(cli))
      la(parsed.services.length === 1, 'single service', parsed)
    })

    it('honors the -- option terminator', () => {
      const cli = ['--', 'start', ':9000', 'test']
      expect(utils.crossArguments(cli)).to.deep.equal([
        'start',
        ':9000',
        'test',
      ])
      const parsed = utils.getArguments(utils.crossArguments(cli))
      la(parsed.services.length === 1, 'single service', parsed)

      expect(
        utils.crossArguments([
          '--',
          '--expect',
          '403',
          'start',
          ':9000',
          'test',
        ]),
      ).to.deep.equal(['--expect', '403', 'start', ':9000', 'test'])
    })

    it('strips inline named options', () => {
      const cli = ['--expect=403', 'start', ':9000', 'test']
      expect(utils.crossArguments(cli)).to.deep.equal([
        'start',
        ':9000',
        'test',
      ])
      const parsed = utils.getArguments(utils.crossArguments(cli))
      la(parsed.services.length === 1, 'single service', parsed)

      expect(
        utils.crossArguments([
          '--proxy-password=secret',
          'start',
          ':9000',
          'test',
        ]),
      ).to.deep.equal(['start', ':9000', 'test'])
    })
  })

  context('getNamedArguments', () => {
    const getNamedArguments = utils.getNamedArguments

    it('reads the proxy password from --proxy-password', () => {
      const named = getNamedArguments([
        '--proxy-host',
        'h',
        '--proxy-port',
        '1',
        '--proxy-user',
        'u',
        '--proxy-password',
        'p',
      ])
      la(named.proxyHost === 'h', 'proxyHost', named)
      la(named.proxyPort === 1, 'proxyPort', named)
      la(named.proxyUser === 'u', 'proxyUser', named)
      la(named.proxyPassword === 'p', 'proxyPassword', named)
    })

    it('reads the proxy password from --proxy-pass alias', () => {
      const named = getNamedArguments([
        '--proxy-host',
        'h',
        '--proxy-port',
        '1',
        '--proxy-user',
        'u',
        '--proxy-pass',
        'p',
      ])
      la(named.proxyHost === 'h', 'proxyHost', named)
      la(named.proxyPort === 1, 'proxyPort', named)
      la(named.proxyUser === 'u', 'proxyUser', named)
      la(named.proxyPassword === 'p', 'proxyPassword', named)
    })
  })

  context('getArguments', () => {
    const getArguments = utils.getArguments

    it('allows 5 arguments', () => {
      const args = ['start', '6000', 'start:web', '6010', 'test']
      const parsed = getArguments(args)
      debug('from %o', args)
      debug('parsed %o', parsed)
      debug('services %o', parsed.services)
      expect({ args, parsed }).to.deep.equal({
        args,
        parsed: {
          services: [
            {
              start: 'npm run start',
              url: ['http://127.0.0.1:6000'],
            },
            {
              start: 'start:web',
              url: ['http://127.0.0.1:6010'],
            },
          ],
          test: 'npm run test',
        },
      })
    })

    it('determines npm script for each command', () => {
      sandbox.stub(utils, 'isPackageScriptName').returns(true)
      const args = ['startA', '6000', 'startB', '6010', 'testC']
      const parsed = getArguments(args)
      debug('from %o', args)
      debug('parsed %o', parsed)
      debug('services %o', parsed.services)
      expect({ args, parsed }).to.deep.equal({
        args,
        parsed: {
          services: [
            {
              start: 'npm run startA',
              url: ['http://127.0.0.1:6000'],
            },
            {
              start: 'npm run startB',
              url: ['http://127.0.0.1:6010'],
            },
          ],
          test: 'npm run testC',
        },
      })
    })

    it('returns 3 arguments', () => {
      const args = ['start', '8080', 'test']
      const parsed = getArguments(args)
      expect({ args, parsed }).to.deep.equal({
        args,
        parsed: {
          services: [
            {
              start: 'npm run start',
              url: ['http://127.0.0.1:8080'],
            },
          ],
          test: 'npm run test',
        },
      })
    })

    it('returns 3 arguments with url', () => {
      expect(
        getArguments(['start', 'http://localhost:8080', 'test']),
      ).to.deep.equal({
        services: [
          {
            start: 'npm run start',
            url: ['http://localhost:8080'],
          },
        ],
        test: 'npm run test',
      })
    })

    it('handles 3 arguments with http-get url', () => {
      expect(
        getArguments(['start', 'http-get://localhost:8080', 'test']),
      ).to.deep.equal({
        services: [
          {
            start: 'npm run start',
            url: ['http-get://localhost:8080'],
          },
        ],
        test: 'npm run test',
      })
    })

    it('understands url plus test', () => {
      expect(getArguments(['6000', 'test'])).to.deep.equal({
        services: [
          {
            start: 'npm run start',
            url: ['http://127.0.0.1:6000'],
          },
        ],
        test: 'npm run test',
      })
    })

    it('understands start plus url', () => {
      // note that this script "start-server" does not exist
      // thus it is left as is - without "npm run" part
      expect(getArguments(['start-server', '6000'])).to.deep.equal({
        services: [
          {
            start: 'start-server',
            url: ['http://127.0.0.1:6000'],
          },
        ],
        test: 'npm run test',
      })
    })

    it('accepts a scheme-less local URL without a start or test command', () => {
      expect(getArguments(['localhost:3000'])).to.deep.equal({
        services: [
          { start: 'npm run start', url: ['http://localhost:3000'] },
        ],
        test: 'npm run test',
      })
    })

    it('accepts local URLs in either two-argument form', () => {
      expect(
        getArguments([
          '0.0.0.0:3000/ready|localhost:3001',
          'test:ci',
        ]),
      ).to.deep.equal({
        services: [
          {
            start: 'npm run start',
            url: [
              'http://0.0.0.0:3000/ready',
              'http://localhost:3001',
            ],
          },
        ],
        test: 'test:ci',
      })
      expect(
        getArguments(['serve:dev', 'localhost:3000']),
      ).to.deep.equal({
        services: [
          { start: 'serve:dev', url: ['http://localhost:3000'] },
        ],
        test: 'npm run test',
      })
    })

    it('does not treat commands beginning with localhost as local URLs', () => {
      for (const command of ['localhost-check', 'localhost:check']) {
        expect(getArguments([':3000', command]).test).to.equal(
          command,
        )
      }
    })

    it('keeps local-host names as commands next to an explicit URL or port', () => {
      expect(getArguments([':3000', 'localhost'])).to.deep.equal({
        services: [
          { start: 'npm run start', url: ['http://127.0.0.1:3000'] },
        ],
        test: 'localhost',
      })
      expect(getArguments(['localhost', ':3000'])).to.deep.equal({
        services: [
          { start: 'localhost', url: ['http://127.0.0.1:3000'] },
        ],
        test: 'npm run test',
      })
    })

    it('understands single :port', () => {
      expect(getArguments([':3000'])).to.deep.equal({
        services: [
          {
            start: 'npm run start',
            url: ['http://127.0.0.1:3000'],
          },
        ],
        test: 'npm run test',
      })
    })

    it('understands single port', () => {
      expect(getArguments(['3000'])).to.deep.equal({
        services: [
          {
            start: 'npm run start',
            url: ['http://127.0.0.1:3000'],
          },
        ],
        test: 'npm run test',
      })
    })

    it('understands several ports', () => {
      expect(getArguments(['3000|4000|5000'])).to.deep.equal({
        services: [
          {
            start: 'npm run start',
            url: [
              'http://127.0.0.1:3000',
              'http://127.0.0.1:4000',
              'http://127.0.0.1:5000',
            ],
          },
        ],
        test: 'npm run test',
      })
    })

    it('asks if command is a script name', () => {
      const args = [
        'custom-command-name',
        '3000',
        'some-test-command',
      ]
      const isPackageScriptName = sandbox
        .stub(utils, 'isPackageScriptName')
        .returns(false)
      const parsed = getArguments(args)
      debug('from %o', args)
      debug('parsed %o', parsed)
      /* eslint-disable-next-line no-unused-expressions */
      expect(isPackageScriptName).to.have.been.calledTwice
      expect(isPackageScriptName).to.have.been.calledWith(
        'custom-command-name',
      )
      expect(isPackageScriptName).to.have.been.calledWith(
        'some-test-command',
      )
    })

    it('understands custom commands', () => {
      // these commands are NOT script names in the package.json
      // thus they will be run as is
      expect(
        getArguments([
          'custom-command --with argument',
          '3000',
          'test-command --x=1',
        ]),
      ).to.deep.equal({
        services: [
          {
            start: 'custom-command --with argument',
            url: ['http://127.0.0.1:3000'],
          },
        ],
        test: 'test-command --x=1',
      })
    })
  })

  context('isUrlOrPort', () => {
    const isUrlOrPort = utils.isUrlOrPort

    it('allows url', () => {
      la(isUrlOrPort('http://localhost'))
      la(isUrlOrPort('http://foo.com'))
      la(isUrlOrPort('http://foo.com/bar/baz.html'))
      la(isUrlOrPort('http://localhost:6000'))
      la(isUrlOrPort('https://google.com'))
    })

    it('allows url with http-get', () => {
      la(isUrlOrPort('http-get://localhost'))
      la(isUrlOrPort('http-get://foo.com'))
      la(isUrlOrPort('http-get://foo.com/bar/baz.html'))
      la(isUrlOrPort('http-get://localhost:6000'))
    })

    it('allows url with https-head', () => {
      la(isUrlOrPort('https-head://localhost:6000'))
    })

    it('allows url with https-options', () => {
      la(isUrlOrPort('https-options://foo'))
    })

    it('allows port number or string', () => {
      la(isUrlOrPort('6006'))
      la(isUrlOrPort(8080))
    })

    it('allows :port string', () => {
      la(isUrlOrPort(':6006'))
    })

    it('allows multiple resources', () => {
      la(isUrlOrPort('http://localhost|http://foo.com'))
    })

    it('detects invalid resource when using multiple', () => {
      la(!isUrlOrPort('http://localhost|http://foo.com|_+9'))
    })
  })

  context('normalizeUrl', () => {
    const normalizeUrl = utils.normalizeUrl

    it('passes url', () => {
      la(
        arrayEq(normalizeUrl('http://localhost'), [
          'http://localhost',
        ]),
      )
      la(
        arrayEq(normalizeUrl('http://localhost:6000'), [
          'http://localhost:6000',
        ]),
      )
    })

    it('changes port to localhost', () => {
      la(arrayEq(normalizeUrl('6006'), ['http://127.0.0.1:6006']))
      la(arrayEq(normalizeUrl(8080), ['http://127.0.0.1:8080']))
    })

    it('changes :port to localhost', () => {
      la(arrayEq(normalizeUrl(':6006'), ['http://127.0.0.1:6006']))
    })

    it('appends http to localhost', () => {
      la(arrayEq(normalizeUrl('localhost'), ['http://localhost']))
      la(
        arrayEq(normalizeUrl('localhost:3030'), [
          'http://localhost:3030',
        ]),
      )
    })

    it('appends http to 127.0.0.1', () => {
      la(arrayEq(normalizeUrl('127.0.0.1'), ['http://127.0.0.1']))
      la(
        arrayEq(normalizeUrl('127.0.0.1:3030'), [
          'http://127.0.0.1:3030',
        ]),
      )
    })

    it('appends http to 0.0.0.0', () => {
      la(arrayEq(normalizeUrl('0.0.0.0'), ['http://0.0.0.0']))
      la(
        arrayEq(normalizeUrl('0.0.0.0:3030'), [
          'http://0.0.0.0:3030',
        ]),
      )
    })

    it('returns original argument if does not know what to do', () => {
      la(
        arrayEq(normalizeUrl('foo'), ['foo']),
        'normalizeUrl("foo") should return ["foo"]',
      )
      la(
        arrayEq(normalizeUrl(808000), [808000]),
        'normalizeUrl(808000) should return [808000]',
      )
    })

    it('parses multiple resources', () => {
      la(
        arrayEq(normalizeUrl(':6006|http://foo.com'), [
          'http://127.0.0.1:6006',
          'http://foo.com',
        ]),
      )
    })
  })
})
